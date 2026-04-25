import "server-only"

import { count, eq, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import {
  generationBatchExports,
  generationBatches,
  generationRecords,
  orders,
  users,
} from "@/src/server/db/schema"
import { nowIso } from "@/src/server/utils/time"

function startOfTodaySql() {
  return new Date(new Date().setHours(0, 0, 0, 0))
    .toISOString()
    .slice(0, 23)
    .replace("T", " ")
}

export async function getAdminStats() {
  const today = startOfTodaySql()

  const [[totalUsers], [todayUsers], [todayOrders], [todayPaid], [todayGenerations], [failedGenerations], [abnormalOrders], [todayBatches], [activeBatches], [todayExports]] =
    await Promise.all([
      db.select({ value: count() }).from(users),
      db.select({ value: count() }).from(users).where(sql`${users.createdAt} >= ${today}`),
      db
        .select({ value: count() })
        .from(orders)
        .where(sql`${orders.createdAt} >= ${today}`),
      db
        .select({
          value: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' and ${orders.createdAt} >= ${today} then ${orders.amountFen} else 0 end), 0)`,
        })
        .from(orders),
      db
        .select({ value: count() })
        .from(generationRecords)
        .where(sql`${generationRecords.createdAt} >= ${today}`),
      db
        .select({ value: count() })
        .from(generationRecords)
        .where(eq(generationRecords.status, "failed")),
      db
        .select({
          value: sql<number>`coalesce(sum(case when ${orders.status} in ('failed', 'closed', 'refunded') then 1 else 0 end), 0)`,
        })
        .from(orders),
      db
        .select({ value: count() })
        .from(generationBatches)
        .where(sql`${generationBatches.createdAt} >= ${today}`),
      db
        .select({ value: count() })
        .from(generationBatches)
        .where(sql`${generationBatches.status} in ('queued', 'processing')`),
      db
        .select({ value: count() })
        .from(generationBatchExports)
        .where(sql`${generationBatchExports.createdAt} >= ${today}`),
    ])

  return {
    totalUsers: Number(totalUsers?.value ?? 0),
    todayNewUsers: Number(todayUsers?.value ?? 0),
    todayOrders: Number(todayOrders?.value ?? 0),
    todayPaidAmountFen: Number(todayPaid?.value ?? 0),
    todayGenerations: Number(todayGenerations?.value ?? 0),
    failedGenerations: Number(failedGenerations?.value ?? 0),
    abnormalOrders: Number(abnormalOrders?.value ?? 0),
    todayBatches: Number(todayBatches?.value ?? 0),
    activeBatches: Number(activeBatches?.value ?? 0),
    todayBatchExports: Number(todayExports?.value ?? 0),
  }
}

export async function writeAdminAction(input: {
  adminUserId: number
  actionType: string
  targetType: string
  targetId?: number | null
  detailJson?: Record<string, unknown> | null
  ip?: string | null
}) {
  const { adminActionLogs } = await import("@/src/server/db/schema")
  await db.insert(adminActionLogs).values({
    adminUserId: input.adminUserId,
    actionType: input.actionType,
    targetType: input.targetType,
    targetId: input.targetId ?? null,
    detailJson: input.detailJson ?? null,
    ip: input.ip ?? null,
    createdAt: nowIso(),
  })
}
