import "server-only"

import { and, desc, eq, gte, like, lte } from "drizzle-orm"

import { ORDER_EXPIRE_MINUTES } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { orders, users } from "@/src/server/db/schema"
import { createOrderNo } from "@/src/server/utils/id"
import { fenToYuan } from "@/src/server/utils/money"
import { minutesFromNow, nowIso } from "@/src/server/utils/time"
import { getPackageById } from "@/src/server/services/package-service"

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
  const offset = Math.max(page - 1, 0) * pageSize
  return db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(pageSize)
    .offset(offset)
}

export async function listAdminOrders(filters?: {
  status?: string
  userId?: number
  email?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  pageSize?: number
}) {
  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = (page - 1) * pageSize
  const conditions = []
  if (filters?.status?.trim()) {
    conditions.push(eq(orders.status, filters.status))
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

  return db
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
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(orders.createdAt))
    .limit(pageSize)
    .offset(offset)
}

export function serializeOrder(order: NonNullable<Awaited<ReturnType<typeof getOrderByOrderNo>>>) {
  return {
    id: String(order.id),
    orderNo: order.orderNo,
    packageId: String(order.packageId),
    packageName: order.packageNameSnapshot,
    status: order.status,
    amount: fenToYuan(order.amountFen),
    amountFen: order.amountFen,
    credits: order.credits + order.bonusCredits,
    baseCredits: order.credits,
    bonusCredits: order.bonusCredits,
    payChannel: order.payChannel,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    expiredAt: order.expiredAt,
    closedAt: order.closedAt,
    closeReason: order.closeReason,
  }
}
