import "server-only"

import { and, count, desc, eq, gte, like, lte, sql } from "drizzle-orm"

import {
  CREDIT_UNIT_PRICE_FEN,
  CUSTOM_RECHARGE_MAX_CREDITS,
  CUSTOM_RECHARGE_MIN_CREDITS,
  ORDER_EXPIRE_MINUTES,
  VIP_MONTHLY_GIFT_CREDITS,
} from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { orders, users } from "@/src/server/db/schema"
import { createOrderNo } from "@/src/server/utils/id"
import { fenToYuan } from "@/src/server/utils/money"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { minutesFromNow, nowIso, toClientDateTime } from "@/src/server/utils/time"
import { getPackageById } from "@/src/server/services/package-service"
import { getMembershipPlanById } from "@/src/server/services/membership-plan-service"

function assertValidRechargeCredits(credits: number) {
  if (!Number.isInteger(credits) || credits <= 0) {
    throw new Error("充值 AI 点必须是正整数")
  }

  if (credits < CUSTOM_RECHARGE_MIN_CREDITS) {
    throw new Error(`单次充值至少 ${CUSTOM_RECHARGE_MIN_CREDITS} 个 AI 点`)
  }

  if (credits > CUSTOM_RECHARGE_MAX_CREDITS) {
    throw new Error(`单次充值最多 ${CUSTOM_RECHARGE_MAX_CREDITS} 个 AI 点`)
  }
}

export async function createCustomRechargeOrder(input: {
  userId: number
  credits: number
  clientIp?: string | null
}) {
  assertValidRechargeCredits(input.credits)

  const now = nowIso()
  const orderNo = createOrderNo()
  const expiredAt = minutesFromNow(ORDER_EXPIRE_MINUTES)

  await db.insert(orders).values({
    orderNo,
    userId: input.userId,
    packageId: null,
    packageNameSnapshot: `自定义充值 ${input.credits} 个 AI 点`,
    orderType: "credit_recharge",
    status: "pending",
    amountFen: input.credits * CREDIT_UNIT_PRICE_FEN,
    credits: input.credits,
    bonusCredits: 0,
    payChannel: "wechat_native",
    clientIp: input.clientIp ?? null,
    paidAt: null,
    expiredAt,
    closedAt: null,
    closeReason: null,
    createdAt: now,
    updatedAt: now,
  })

  return getOrderByOrderNo(orderNo, input.userId)
}

export async function createRechargeOrder(input: {
  userId: number
  packageId: number
  clientIp?: string | null
}) {
  const pkg = await getPackageById(input.packageId)
  if (!pkg || pkg.status !== "active") {
    throw new Error("充值套餐不存在或已下架")
  }

  const now = nowIso()
  const orderNo = createOrderNo()
  const expiredAt = minutesFromNow(ORDER_EXPIRE_MINUTES)

  await db.insert(orders).values({
    orderNo,
    userId: input.userId,
    packageId: pkg.id,
    packageNameSnapshot: pkg.name,
    orderType: "credit_recharge",
    status: "pending",
    amountFen: pkg.priceFen,
    credits: pkg.credits,
    bonusCredits: pkg.bonusCredits,
    payChannel: "wechat_native",
    clientIp: input.clientIp ?? null,
    paidAt: null,
    expiredAt,
    closedAt: null,
    closeReason: null,
    createdAt: now,
    updatedAt: now,
  })

  return getOrderByOrderNo(orderNo, input.userId)
}

export async function createMembershipOrder(input: {
  userId: number
  planId: number
  clientIp?: string | null
}) {
  const plan = await getMembershipPlanById(input.planId)
  if (!plan || plan.status !== "active" || plan.tier !== "vip") {
    throw new Error("会员套餐不存在或已下架")
  }

  const now = nowIso()
  const orderNo = createOrderNo()
  const expiredAt = minutesFromNow(ORDER_EXPIRE_MINUTES)

  await db.insert(orders).values({
    orderNo,
    userId: input.userId,
    packageId: plan.id,
    packageNameSnapshot: plan.name,
    orderType: "vip_upgrade",
    status: "pending",
    amountFen: plan.priceFen,
    credits: VIP_MONTHLY_GIFT_CREDITS,
    bonusCredits: 0,
    payChannel: "wechat_native",
    clientIp: input.clientIp ?? null,
    paidAt: null,
    expiredAt,
    closedAt: null,
    closeReason: null,
    createdAt: now,
    updatedAt: now,
  })

  return getOrderByOrderNo(orderNo, input.userId)
}

export async function getOrderByOrderNo(orderNo: string, userId?: number) {
  const conditions = [eq(orders.orderNo, orderNo)]
  if (typeof userId === "number") {
    conditions.push(eq(orders.userId, userId))
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(and(...conditions))
    .limit(1)

  if (!order) return null
  return order
}

export async function listOrdersByUser(userId: number, page = 1, pageSize = 20) {
  const pagination = normalizePagination({ page, pageSize })
  const where = and(eq(orders.userId, userId), eq(orders.orderType, "credit_recharge"))
  const [items, [totalRow], [summaryRow]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(pagination.pageSize)
      .offset(pagination.offset),
    db.select({ total: count() }).from(orders).where(where),
    db
      .select({
        totalPaidAmountFen: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then ${orders.amountFen} else 0 end), 0)`,
        totalPaidCredits: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then ${orders.credits} + ${orders.bonusCredits} else 0 end), 0)`,
      })
      .from(orders)
      .where(where),
  ])
  const totalPaidAmountFen = Number(summaryRow?.totalPaidAmountFen ?? 0)

  return {
    items,
    pagination: buildPaginationMeta({
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
    summary: {
      totalPaidAmount: fenToYuan(totalPaidAmountFen),
      totalPaidAmountFen,
      totalPaidCredits: Number(summaryRow?.totalPaidCredits ?? 0),
    },
  }
}

export async function listAdminOrders(filters?: {
  status?: string
  payChannel?: string
  userId?: number
  email?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []
  if (filters?.status?.trim()) {
    conditions.push(eq(orders.status, filters.status))
  }
  if (filters?.payChannel?.trim()) {
    conditions.push(eq(orders.payChannel, filters.payChannel))
  }
  if (filters?.userId) {
    conditions.push(eq(orders.userId, filters.userId))
  }
  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.dateFrom?.trim()) {
    conditions.push(gte(orders.createdAt, `${filters.dateFrom.trim()} 00:00:00.000`))
  }
  if (filters?.dateTo?.trim()) {
    conditions.push(lte(orders.createdAt, `${filters.dateTo.trim()} 23:59:59.999`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const base = db
    .select({
      id: orders.id,
      orderNo: orders.orderNo,
      userId: orders.userId,
      email: users.email,
      packageId: orders.packageId,
      packageNameSnapshot: orders.packageNameSnapshot,
      orderType: orders.orderType,
      status: orders.status,
      amountFen: orders.amountFen,
      credits: orders.credits,
      bonusCredits: orders.bonusCredits,
      payChannel: orders.payChannel,
      clientIp: orders.clientIp,
      paidAt: orders.paidAt,
      expiredAt: orders.expiredAt,
      closedAt: orders.closedAt,
      closeReason: orders.closeReason,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(pageSize)
    .offset(offset)

  const [items, [totalRow]] = await Promise.all([
    base,
    db
      .select({ total: count() })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(where),
  ])

  return {
    items,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export function serializeOrder(order: NonNullable<Awaited<ReturnType<typeof getOrderByOrderNo>>>) {
  return {
    id: String(order.id),
    orderNo: order.orderNo,
    packageId: order.packageId === null ? null : String(order.packageId),
    packageName: order.packageNameSnapshot,
    orderType: order.orderType,
    status: order.status,
    amount: fenToYuan(order.amountFen),
    amountFen: order.amountFen,
    credits: order.credits + order.bonusCredits,
    baseCredits: order.credits,
    bonusCredits: order.bonusCredits,
    payChannel: order.payChannel,
    createdAt: toClientDateTime(order.createdAt),
    paidAt: toClientDateTime(order.paidAt),
    expiredAt: toClientDateTime(order.expiredAt),
    closedAt: toClientDateTime(order.closedAt),
    closeReason: order.closeReason,
  }
}
