import "server-only"

import { and, desc, eq, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { orders, paymentCallbacks, paymentTransactions } from "@/src/server/db/schema"
import {
  createWechatJsapiOrder,
  createWechatNativeOrder,
  isWechatV2XmlPayload,
  parseWechatV2Notify,
  verifyAndDecryptWechatNotify,
} from "@/src/server/integrations/wechat/native"
import { createPaymentNo } from "@/src/server/utils/id"
import { isPastTime, nowIso, toClientDateTime } from "@/src/server/utils/time"
import { applyWalletChange } from "@/src/server/services/wallet-service"
import { getMembershipPlanById } from "@/src/server/services/membership-plan-service"
import { applyMembershipGrant } from "@/src/server/services/membership-service"
import { applyRechargeRebateOnPaidOrder } from "@/src/server/services/invitation-service"

const CALLBACK_ERROR_MESSAGE_MAX_LENGTH = 500

function normalizeErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "回调处理失败"
  return message.slice(0, CALLBACK_ERROR_MESSAGE_MAX_LENGTH)
}

async function markOrderClosedIfExpired(orderId: number) {
  const now = nowIso()
  await db
    .update(orders)
    .set({
      status: "closed",
      closedAt: now,
      closeReason: "payment_expired",
      updatedAt: now,
    })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
}

function getPaymentDescription(order: typeof orders.$inferSelect) {
  return order.orderType === "vip_upgrade"
    ? `会员开通 ${order.packageNameSnapshot}`
    : `单词卡片 ${order.packageNameSnapshot}`
}

async function getPayableOrder(input: { userId: number; orderNo: string }) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.orderNo, input.orderNo), eq(orders.userId, input.userId)))
    .limit(1)

  if (!order) {
    throw new Error("订单不存在")
  }

  if (order.status !== "pending") {
    throw new Error("当前订单状态不允许支付")
  }

  if (isPastTime(order.expiredAt)) {
    await markOrderClosedIfExpired(order.id)
    throw new Error("订单已过期，请重新发起支付")
  }

  return order
}

async function getNextPaymentAttempt(orderId: number) {
  const [{ maxAttempt }] = await db
    .select({
      maxAttempt:
        sql<number>`coalesce(max(${paymentTransactions.attemptNo}), 0)`.as("max_attempt"),
    })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.orderId, orderId))

  return Number(maxAttempt ?? 0) + 1
}

async function persistCallbackFailure(input: {
  callbackRecordId: number | null
  channel: string
  callbackType: string
  callbackId: string | null
  outTradeNo: string | null
  verifyStatus: "verified" | "failed"
  headersJson: Record<string, string>
  bodyText: string
  error: unknown
}) {
  const errorMessage = normalizeErrorMessage(input.error)
  const processedAt = nowIso()

  if (input.callbackRecordId) {
    await db
      .update(paymentCallbacks)
      .set({
        verifyStatus: input.verifyStatus,
        processStatus: "failed",
        errorMessage,
        processedAt,
      })
      .where(eq(paymentCallbacks.id, input.callbackRecordId))
    return
  }

  await db.insert(paymentCallbacks).values({
    orderId: null,
    paymentTransactionId: null,
    channel: input.channel,
    callbackType: input.callbackType,
    callbackId: input.callbackId,
    outTradeNo: input.outTradeNo,
    verifyStatus: input.verifyStatus,
    processStatus: "failed",
    headersJson: input.headersJson,
    bodyText: input.bodyText,
    parsedJson: null,
    errorMessage,
    createdAt: processedAt,
    processedAt,
  })
}

export async function fulfillPaidOrder(
  executor: any,
  input: {
    order: typeof orders.$inferSelect
    paymentTransactionId: number
    transactionId: string | null
  },
) {
  await executor
    .update(orders)
    .set({
      status: "paid",
      paidAt: nowIso(),
      updatedAt: nowIso(),
    })
    .where(eq(orders.id, input.order.id))

  await executor
    .update(paymentTransactions)
    .set({
      channelTransactionNo: input.transactionId,
      channelStatus: "paid",
      paidAt: nowIso(),
      updatedAt: nowIso(),
    })
    .where(eq(paymentTransactions.id, input.paymentTransactionId))

  if (input.order.orderType === "vip_upgrade") {
    if (!input.order.packageId) {
      throw new Error("会员订单缺少套餐信息")
    }

    const plan = await getMembershipPlanById(input.order.packageId)
    if (!plan) {
      throw new Error("会员套餐不存在")
    }

    await applyMembershipGrant(executor, {
      userId: input.order.userId,
      orderId: input.order.id,
      membershipPlanId: plan.id,
      tier: plan.tier === "super" ? "super" : "vip",
      durationDays: plan.durationDays,
      planName: plan.name,
    })

    const giftCredits = input.order.credits + input.order.bonusCredits
    if (giftCredits > 0) {
      await applyWalletChange(executor, {
        userId: input.order.userId,
        changeType: "membership_gift",
        direction: "in",
        credits: giftCredits,
        relatedOrderId: input.order.id,
        remark: `订单 ${input.order.orderNo} VIP 赠送 AI 点`,
      })
    }
    return
  }

  await applyWalletChange(executor, {
    userId: input.order.userId,
    changeType: "recharge",
    direction: "in",
    credits: input.order.credits + input.order.bonusCredits,
    relatedOrderId: input.order.id,
    remark: `订单 ${input.order.orderNo} 充值到账`,
  })

  await applyRechargeRebateOnPaidOrder(executor, input.order)
}

export async function createWechatPaymentForOrder(input: {
  userId: number
  orderNo: string
}) {
  const order = await getPayableOrder(input)
  const attemptNo = await getNextPaymentAttempt(order.id)
  const paymentNo = createPaymentNo()
  const outTradeNo = `${paymentNo}${attemptNo}`
  const payment = await createWechatNativeOrder({
    description: getPaymentDescription(order),
    outTradeNo,
    amountFen: order.amountFen,
    clientIp: order.clientIp || "127.0.0.1",
    timeExpire: order.expiredAt,
    attach: order.orderNo,
  })

  await db.insert(paymentTransactions).values({
    paymentNo,
    orderId: order.id,
    attemptNo,
    channel: "wechat_native",
    outTradeNo,
    channelTransactionNo: null,
    prepayId: payment.prepayId,
    tradeType: "NATIVE",
    qrCodeUrl: payment.codeUrl,
    channelStatus: "created",
    expiredAt: order.expiredAt,
    requestPayload: {
      orderNo: order.orderNo,
      amountFen: order.amountFen,
    },
    responsePayload: payment.raw,
    paidAt: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  })

  return {
    paymentNo,
    orderNo: order.orderNo,
    outTradeNo,
    qrCodeUrl: payment.codeUrl,
    amountFen: order.amountFen,
    mode: payment.mode,
    expiredAt: toClientDateTime(order.expiredAt),
  }
}

export async function createWechatJsapiPaymentForOrder(input: {
  userId: number
  orderNo: string
  openid: string
}) {
  const order = await getPayableOrder(input)
  const attemptNo = await getNextPaymentAttempt(order.id)
  const paymentNo = createPaymentNo()
  const outTradeNo = `${paymentNo}${attemptNo}`
  const payment = await createWechatJsapiOrder({
    description: getPaymentDescription(order),
    outTradeNo,
    amountFen: order.amountFen,
    clientIp: order.clientIp || "127.0.0.1",
    timeExpire: order.expiredAt,
    attach: order.orderNo,
    openid: input.openid,
  })

  const now = nowIso()

  await db.transaction(async (tx) => {
    await tx.insert(paymentTransactions).values({
      paymentNo,
      orderId: order.id,
      attemptNo,
      channel: "wechat_jsapi",
      outTradeNo,
      channelTransactionNo: null,
      prepayId: payment.prepayId,
      tradeType: "JSAPI",
      qrCodeUrl: null,
      channelStatus: "created",
      expiredAt: order.expiredAt,
      requestPayload: {
        orderNo: order.orderNo,
        amountFen: order.amountFen,
        openid: input.openid,
      },
      responsePayload: payment.raw,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    })

    await tx
      .update(orders)
      .set({
        payChannel: "wechat_jsapi",
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
  })

  return {
    paymentNo,
    orderNo: order.orderNo,
    outTradeNo,
    prepayId: payment.prepayId,
    payParams: payment.payParams,
    amountFen: order.amountFen,
    mode: payment.mode,
    expiredAt: toClientDateTime(order.expiredAt),
  }
}

export async function handleWechatNotify(headers: Headers, rawBody: string) {
  if (isWechatV2XmlPayload(rawBody)) {
    return handleWechatNotifyV2(headers, rawBody)
  }

  let callbackRecordId: number | null = null
  const headerMap = Object.fromEntries(headers.entries())
  let verifyStatus: "verified" | "failed" = "failed"
  let callbackId: string | null = headers.get("wechatpay-request-id")
  let outTradeNo: string | null = null
  let callbackChannel = "wechat"

  try {
    const { notify, resource } = verifyAndDecryptWechatNotify({
      headers,
      rawBody,
    })
    verifyStatus = "verified"
    callbackId = notify.id

    outTradeNo = String(resource.out_trade_no || "")
    const transactionId = resource.transaction_id
      ? String(resource.transaction_id)
      : null
    const tradeState = String(resource.trade_state || "")
    const amountTotal = Number((resource.amount as { total?: number } | undefined)?.total || 0)

    const [paymentTransaction] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.outTradeNo, outTradeNo))
      .limit(1)

    const orderId = paymentTransaction?.orderId ?? null
    callbackChannel = paymentTransaction?.channel ?? callbackChannel

    const insertResult = await db.insert(paymentCallbacks).values({
      orderId,
      paymentTransactionId: paymentTransaction?.id ?? null,
      channel: callbackChannel,
      callbackType: "pay_notify",
      callbackId: notify.id,
      outTradeNo: outTradeNo,
      verifyStatus: "verified",
      processStatus: "processing",
      headersJson: headerMap,
      bodyText: rawBody,
      parsedJson: {
        notify,
        resource,
      },
      errorMessage: null,
      createdAt: nowIso(),
      processedAt: null,
    })

    callbackRecordId = Number(insertResult[0]?.insertId ?? 0) || null

    if (!paymentTransaction) {
      throw new Error("支付交易不存在")
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, paymentTransaction.orderId))
      .limit(1)

    if (!order) {
      throw new Error("本地订单不存在")
    }

    if (order.amountFen !== amountTotal) {
      throw new Error("支付金额校验失败")
    }

    if (tradeState !== "SUCCESS") {
      await db
        .update(paymentCallbacks)
        .set({
          processStatus: "ignored",
          errorMessage: `trade_state=${tradeState}`,
          processedAt: nowIso(),
        })
        .where(eq(paymentCallbacks.id, callbackRecordId!))

      return { alreadyProcessed: false, orderNo: order.orderNo, ignored: true }
    }

    const result = await db.transaction(async (tx) => {
      const [freshOrder] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .limit(1)
        .for("update")

      if (!freshOrder) {
        throw new Error("订单不存在")
      }

      if (freshOrder.status === "paid") {
        return { alreadyProcessed: true, orderNo: freshOrder.orderNo }
      }

      await fulfillPaidOrder(tx, {
        order: freshOrder,
        paymentTransactionId: paymentTransaction.id,
        transactionId,
      })

      return { alreadyProcessed: false, orderNo: freshOrder.orderNo }
    })

    await db
      .update(paymentCallbacks)
      .set({
        processStatus: result.alreadyProcessed ? "already_processed" : "processed",
        processedAt: nowIso(),
      })
      .where(eq(paymentCallbacks.id, callbackRecordId!))

    return result
  } catch (error) {
    await persistCallbackFailure({
      callbackRecordId,
      channel: callbackChannel,
      callbackType: "pay_notify",
      callbackId,
      outTradeNo,
      verifyStatus,
      headersJson: headerMap,
      bodyText: rawBody,
      error,
    })

    throw error
  }
}

async function handleWechatNotifyV2(headers: Headers, rawBody: string) {
  const headerMap = Object.fromEntries(headers.entries())
  let callbackRecordId: number | null = null
  let verifyStatus: "verified" | "failed" = "failed"
  let callbackId: string | null = null
  let outTradeNo: string | null = null
  let callbackChannel = "wechat"

  try {
    const parsed = parseWechatV2Notify(rawBody)
    verifyStatus = "verified"
    outTradeNo = parsed.out_trade_no || ""
    const transactionId = parsed.transaction_id || null
    callbackId = transactionId
    const totalFee = Number(parsed.total_fee || 0)
    const tradeState =
      parsed.return_code === "SUCCESS" && parsed.result_code === "SUCCESS"
        ? "SUCCESS"
        : "FAIL"

    const [paymentTransaction] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.outTradeNo, outTradeNo))
      .limit(1)

    const orderId = paymentTransaction?.orderId ?? null
    callbackChannel = paymentTransaction?.channel ?? callbackChannel

    const insertResult = await db.insert(paymentCallbacks).values({
      orderId,
      paymentTransactionId: paymentTransaction?.id ?? null,
      channel: callbackChannel,
      callbackType: "pay_notify_v2",
      callbackId: transactionId,
      outTradeNo: outTradeNo,
      verifyStatus: "verified",
      processStatus: "processing",
      headersJson: headerMap,
      bodyText: rawBody,
      parsedJson: parsed,
      errorMessage: null,
      createdAt: nowIso(),
      processedAt: null,
    })

    callbackRecordId = Number(insertResult[0]?.insertId ?? 0) || null

    if (!paymentTransaction) {
      throw new Error("支付交易不存在")
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, paymentTransaction.orderId))
      .limit(1)

    if (!order) {
      throw new Error("本地订单不存在")
    }

    if (order.amountFen !== totalFee) {
      throw new Error("支付金额校验失败")
    }

    if (tradeState !== "SUCCESS") {
      await db
        .update(paymentCallbacks)
        .set({
          processStatus: "ignored",
          errorMessage: `trade_state=${tradeState}`,
          processedAt: nowIso(),
        })
        .where(eq(paymentCallbacks.id, callbackRecordId!))

      return { protocol: "v2", success: true, ignored: true }
    }

    const result = await db.transaction(async (tx) => {
      const [freshOrder] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .limit(1)
        .for("update")

      if (!freshOrder) {
        throw new Error("订单不存在")
      }

      if (freshOrder.status === "paid") {
        return { alreadyProcessed: true, orderNo: freshOrder.orderNo }
      }

      await fulfillPaidOrder(tx, {
        order: freshOrder,
        paymentTransactionId: paymentTransaction.id,
        transactionId,
      })

      return { alreadyProcessed: false, orderNo: freshOrder.orderNo }
    })

    await db
      .update(paymentCallbacks)
      .set({
        processStatus: result.alreadyProcessed ? "already_processed" : "processed",
        processedAt: nowIso(),
      })
      .where(eq(paymentCallbacks.id, callbackRecordId!))

    return { protocol: "v2", success: true, ...result }
  } catch (error) {
    await persistCallbackFailure({
      callbackRecordId,
      channel: callbackChannel,
      callbackType: "pay_notify_v2",
      callbackId,
      outTradeNo,
      verifyStatus,
      headersJson: headerMap,
      bodyText: rawBody,
      error,
    })

    throw error
  }
}

export async function listPaymentTransactions(orderId: number) {
  return db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.orderId, orderId))
    .orderBy(desc(paymentTransactions.createdAt))
}

export async function listPaymentCallbacks(orderId: number) {
  return db
    .select()
    .from(paymentCallbacks)
    .where(eq(paymentCallbacks.orderId, orderId))
    .orderBy(desc(paymentCallbacks.createdAt))
}
