import "server-only"

import { and, desc, eq, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { orders, paymentCallbacks, paymentTransactions } from "@/src/server/db/schema"
import {
  createWechatNativeOrder,
  isWechatV2XmlPayload,
  parseWechatV2Notify,
  verifyAndDecryptWechatNotify,
} from "@/src/server/integrations/wechat/native"
import { env } from "@/src/server/env"
import { createPaymentNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import { applyWalletChange } from "@/src/server/services/wallet-service"

export async function createWechatPaymentForOrder(input: {
  userId: number
  orderNo: string
}) {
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

  const [{ maxAttempt }] = await db
    .select({
      maxAttempt:
        sql<number>`coalesce(max(${paymentTransactions.attemptNo}), 0)`.as("max_attempt"),
    })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.orderId, order.id))

  const attemptNo = Number(maxAttempt ?? 0) + 1
  const paymentNo = createPaymentNo()
  const outTradeNo = `${paymentNo}${attemptNo}`

  const payment = await createWechatNativeOrder({
    description: `单词卡片 ${order.packageNameSnapshot}`,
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
    mode: payment.mode,
    expiredAt: order.expiredAt,
  }
}

export async function handleWechatNotify(headers: Headers, rawBody: string) {
  if (isWechatV2XmlPayload(rawBody)) {
    return handleWechatNotifyV2(headers, rawBody)
  }

  let callbackRecordId: number | null = null
  const headerMap = Object.fromEntries(headers.entries())

  try {
    const { notify, resource } = verifyAndDecryptWechatNotify({
      headers,
      rawBody,
    })

    const outTradeNo = String(resource.out_trade_no || "")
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

    const insertResult = await db.insert(paymentCallbacks).values({
      orderId,
      paymentTransactionId: paymentTransaction?.id ?? null,
      channel: "wechat_native",
      callbackType: "pay_notify",
      callbackId: notify.id,
      outTradeNo,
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

      if (!freshOrder) {
        throw new Error("订单不存在")
      }

      if (freshOrder.status === "paid") {
        return { alreadyProcessed: true, orderNo: freshOrder.orderNo }
      }

      await tx
        .update(orders)
        .set({
          status: "paid",
          paidAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(orders.id, freshOrder.id))

      await tx
        .update(paymentTransactions)
        .set({
          channelTransactionNo: transactionId,
          channelStatus: "paid",
          paidAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(paymentTransactions.id, paymentTransaction.id))

      await applyWalletChange(tx, {
        userId: freshOrder.userId,
        changeType: "recharge",
        direction: "in",
        credits: freshOrder.credits + freshOrder.bonusCredits,
        relatedOrderId: freshOrder.id,
        remark: `订单 ${freshOrder.orderNo} 充值到账`,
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
    await db.insert(paymentCallbacks).values({
      orderId: null,
      paymentTransactionId: null,
      channel: "wechat_native",
      callbackType: "pay_notify",
      callbackId: headers.get("wechatpay-request-id"),
      outTradeNo: null,
      verifyStatus: "failed",
      processStatus: "failed",
      headersJson: headerMap,
      bodyText: rawBody,
      parsedJson: null,
      errorMessage: error instanceof Error ? error.message : "回调处理失败",
      createdAt: nowIso(),
      processedAt: nowIso(),
    })

    throw error
  }
}

async function handleWechatNotifyV2(headers: Headers, rawBody: string) {
  const headerMap = Object.fromEntries(headers.entries())

  try {
    const parsed = parseWechatV2Notify(rawBody)
    const outTradeNo = parsed.out_trade_no || ""
    const transactionId = parsed.transaction_id || null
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

    const insertResult = await db.insert(paymentCallbacks).values({
      orderId,
      paymentTransactionId: paymentTransaction?.id ?? null,
      channel: "wechat_native",
      callbackType: "pay_notify_v2",
      callbackId: transactionId,
      outTradeNo,
      verifyStatus: "verified",
      processStatus: "processing",
      headersJson: headerMap,
      bodyText: rawBody,
      parsedJson: parsed,
      errorMessage: null,
      createdAt: nowIso(),
      processedAt: null,
    })

    const callbackRecordId = Number(insertResult[0]?.insertId ?? 0) || null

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

      if (!freshOrder) {
        throw new Error("订单不存在")
      }

      if (freshOrder.status === "paid") {
        return { alreadyProcessed: true, orderNo: freshOrder.orderNo }
      }

      await tx
        .update(orders)
        .set({
          status: "paid",
          paidAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(orders.id, freshOrder.id))

      await tx
        .update(paymentTransactions)
        .set({
          channelTransactionNo: transactionId,
          channelStatus: "paid",
          paidAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(paymentTransactions.id, paymentTransaction.id))

      await applyWalletChange(tx, {
        userId: freshOrder.userId,
        changeType: "recharge",
        direction: "in",
        credits: freshOrder.credits + freshOrder.bonusCredits,
        relatedOrderId: freshOrder.id,
        remark: `订单 ${freshOrder.orderNo} 充值到账`,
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
    await db.insert(paymentCallbacks).values({
      orderId: null,
      paymentTransactionId: null,
      channel: "wechat_native",
      callbackType: "pay_notify_v2",
      callbackId: null,
      outTradeNo: null,
      verifyStatus: "failed",
      processStatus: "failed",
      headersJson: headerMap,
      bodyText: rawBody,
      parsedJson: null,
      errorMessage: error instanceof Error ? error.message : "回调处理失败",
      createdAt: nowIso(),
      processedAt: nowIso(),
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

export async function mockCompleteOrderForUser(input: {
  userId: number
  orderNo: string
}) {
  if (!env.allowDevPaymentMock) {
    throw new Error("当前环境未开启本地模拟支付")
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.orderNo, input.orderNo), eq(orders.userId, input.userId)))
    .limit(1)

  if (!order) {
    throw new Error("订单不存在")
  }

  if (order.status === "paid") {
    return { alreadyProcessed: true, orderNo: order.orderNo }
  }

  return db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({
        status: "paid",
        paidAt: nowIso(),
        updatedAt: nowIso(),
      })
      .where(eq(orders.id, order.id))

    await applyWalletChange(tx, {
      userId: order.userId,
      changeType: "recharge",
      direction: "in",
      credits: order.credits + order.bonusCredits,
      relatedOrderId: order.id,
      remark: `本地模拟支付到账 ${order.orderNo}`,
    })

    return { alreadyProcessed: false, orderNo: order.orderNo }
  })
}
