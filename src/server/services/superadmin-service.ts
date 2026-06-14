import "server-only"

import type { SQL } from "drizzle-orm"
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  like,
  sql,
} from "drizzle-orm"

import { GENERATION_COST_CREDITS } from "@/lib/pricing"
import { db } from "@/src/server/db"
import {
  creditLedger,
  generationRecords,
  orders,
  userSessions,
  users,
  wallets,
} from "@/src/server/db/schema"
import {
  isFutureTime,
  nowIso,
  parseStoredDateTime,
  startOfTodaySql,
  toBeijingSqlDateTime,
} from "@/src/server/utils/time"
import type {
  SuperadminMetrics,
  SuperadminOverview,
  SuperadminRecentGeneration,
  SuperadminRecentOrder,
  SuperadminUserSort,
  SuperadminUserUsage,
} from "@/types/superadmin"

type CacheEntry<T> = {
  expiresAt: number
  value: T
}

const cache = new Map<string, CacheEntry<unknown>>()

function minutesAgoSql(minutes: number) {
  return toBeijingSqlDateTime(new Date(Date.now() - minutes * 60 * 1000))
}

function toNumber(value: unknown) {
  return Number(value ?? 0)
}

function toTimestamp(value?: string | null) {
  if (!value) return 0
  const timestamp = parseStoredDateTime(value).getTime()
  return Number.isFinite(timestamp) ? timestamp : 0
}

function latestDate(...values: Array<string | null | undefined>) {
  const latest = values.reduce(
    (max, value) => Math.max(max, toTimestamp(value)),
    0,
  )

  return latest > 0 ? toBeijingSqlDateTime(new Date(latest)) : nowIso()
}

async function withSuperadminCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
) {
  const existing = cache.get(key) as CacheEntry<T> | undefined
  if (existing && existing.expiresAt > Date.now()) {
    return existing.value
  }

  const value = await loader()
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
  return value
}

export function clearSuperadminCache() {
  for (const key of cache.keys()) {
    if (key.startsWith("superadmin:")) {
      cache.delete(key)
    }
  }
}

async function getTodayActiveUsers(today: string) {
  const [generationRows, orderRows, sessionRows] = await Promise.all([
    db
      .select({ userId: generationRecords.userId })
      .from(generationRecords)
      .where(gte(generationRecords.createdAt, today))
      .groupBy(generationRecords.userId),
    db
      .select({ userId: orders.userId })
      .from(orders)
      .where(gte(orders.createdAt, today))
      .groupBy(orders.userId),
    db
      .select({ userId: userSessions.userId })
      .from(userSessions)
      .where(gte(userSessions.lastSeenAt, today))
      .groupBy(userSessions.userId),
  ])

  return new Set([
    ...generationRows.map((row) => row.userId),
    ...orderRows.map((row) => row.userId),
    ...sessionRows.map((row) => row.userId),
  ]).size
}

async function getSuperadminMetrics() {
  return withSuperadminCache("superadmin:metrics:v1", 15_000, async () => {
    const today = startOfTodaySql()
    const now = nowIso()
    const activeWindow = minutesAgoSql(10)

    const [
      [userStats],
      [orderStats],
      [generationStats],
      [giftStats],
      [walletStats],
      [recentlyActiveStats],
      todayActiveUsers,
    ] = await Promise.all([
      db
        .select({
          totalUsers: count(),
          totalCustomers: sql<number>`coalesce(sum(case when ${users.role} = 'user' then 1 else 0 end), 0)`,
          totalAdmins: sql<number>`coalesce(sum(case when ${users.role} = 'admin' then 1 else 0 end), 0)`,
          activeUsers: sql<number>`coalesce(sum(case when ${users.status} = 'active' then 1 else 0 end), 0)`,
          disabledUsers: sql<number>`coalesce(sum(case when ${users.status} <> 'active' then 1 else 0 end), 0)`,
          todayNewUsers: sql<number>`coalesce(sum(case when ${users.createdAt} >= ${today} then 1 else 0 end), 0)`,
          activeVipUsers: sql<number>`coalesce(sum(case when ${users.vipTier} <> 'free' and ${users.vipExpireAt} > ${now} then 1 else 0 end), 0)`,
          expiredVipUsers: sql<number>`coalesce(sum(case when ${users.vipTier} <> 'free' and (${users.vipExpireAt} is null or ${users.vipExpireAt} <= ${now}) then 1 else 0 end), 0)`,
          freeUsers: sql<number>`coalesce(sum(case when ${users.vipTier} = 'free' or ${users.vipExpireAt} is null or ${users.vipExpireAt} <= ${now} then 1 else 0 end), 0)`,
        })
        .from(users),
      db
        .select({
          totalOrders: count(),
          paidOrders: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then 1 else 0 end), 0)`,
          abnormalOrders: sql<number>`coalesce(sum(case when ${orders.status} in ('failed', 'closed', 'refunded') then 1 else 0 end), 0)`,
          totalRevenueFen: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then ${orders.amountFen} else 0 end), 0)`,
          todayRevenueFen: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' and coalesce(${orders.paidAt}, ${orders.createdAt}) >= ${today} then ${orders.amountFen} else 0 end), 0)`,
        })
        .from(orders),
      db
        .select({
          totalGenerations: count(),
          successGenerations: sql<number>`coalesce(sum(case when ${generationRecords.status} = 'success' then 1 else 0 end), 0)`,
          failedGenerations: sql<number>`coalesce(sum(case when ${generationRecords.status} = 'failed' then 1 else 0 end), 0)`,
          processingGenerations: sql<number>`coalesce(sum(case when ${generationRecords.status} in ('queued', 'processing') then 1 else 0 end), 0)`,
          todayGenerations: sql<number>`coalesce(sum(case when ${generationRecords.createdAt} >= ${today} then 1 else 0 end), 0)`,
          todayGenerationUsers: sql<number>`count(distinct case when ${generationRecords.createdAt} >= ${today} then ${generationRecords.userId} end)`,
          zeroCostGenerations: sql<number>`coalesce(sum(case when ${generationRecords.costCredits} = 0 then 1 else 0 end), 0)`,
        })
        .from(generationRecords),
      db
        .select({
          giftCreditsIssued: sql<number>`coalesce(sum(case when ${creditLedger.changeType} in ('register_gift', 'membership_gift') then ${creditLedger.credits} else 0 end), 0)`,
          dailyLoginGiftIssuedCredits: sql<number>`coalesce(sum(case when ${creditLedger.changeType} = 'daily_login_gift' then ${creditLedger.credits} else 0 end), 0)`,
          dailyLoginGiftExpiredCredits: sql<number>`coalesce(sum(case when ${creditLedger.changeType} = 'daily_login_gift_expire' then ${creditLedger.credits} else 0 end), 0)`,
        })
        .from(creditLedger),
      db
        .select({
          totalAvailableCredits: sql<number>`coalesce(sum(${wallets.availableCredits}), 0)`,
          totalRechargedCredits: sql<number>`coalesce(sum(${wallets.totalRechargedCredits}), 0)`,
          totalConsumedCredits: sql<number>`coalesce(sum(${wallets.totalConsumedCredits}), 0)`,
        })
        .from(wallets),
      db
        .select({
          recentlyActiveUsers: sql<number>`count(distinct ${userSessions.userId})`,
        })
        .from(userSessions)
        .where(
          and(
            isNull(userSessions.revokedAt),
            gt(userSessions.expiredAt, now),
            gte(userSessions.lastSeenAt, activeWindow),
          ),
        ),
      getTodayActiveUsers(today),
    ])

    const giftCreditsIssued = toNumber(giftStats?.giftCreditsIssued)
    const dailyLoginGiftIssuedCredits = toNumber(
      giftStats?.dailyLoginGiftIssuedCredits,
    )

    return {
      totalCustomers: toNumber(userStats?.totalCustomers),
      totalUsers: toNumber(userStats?.totalUsers),
      totalAdmins: toNumber(userStats?.totalAdmins),
      activeUsers: toNumber(userStats?.activeUsers),
      disabledUsers: toNumber(userStats?.disabledUsers),
      todayNewUsers: toNumber(userStats?.todayNewUsers),
      totalRevenueFen: toNumber(orderStats?.totalRevenueFen),
      todayRevenueFen: toNumber(orderStats?.todayRevenueFen),
      totalOrders: toNumber(orderStats?.totalOrders),
      paidOrders: toNumber(orderStats?.paidOrders),
      abnormalOrders: toNumber(orderStats?.abnormalOrders),
      totalGenerations: toNumber(generationStats?.totalGenerations),
      successGenerations: toNumber(generationStats?.successGenerations),
      failedGenerations: toNumber(generationStats?.failedGenerations),
      processingGenerations: toNumber(generationStats?.processingGenerations),
      todayGenerations: toNumber(generationStats?.todayGenerations),
      todayGenerationUsers: toNumber(generationStats?.todayGenerationUsers),
      zeroCostGenerations: toNumber(generationStats?.zeroCostGenerations),
      giftCreditsIssued,
      giftGenerationCapacity: Math.floor(
        giftCreditsIssued / GENERATION_COST_CREDITS,
      ),
      dailyLoginGiftIssuedCredits,
      dailyLoginGiftExpiredCredits: toNumber(
        giftStats?.dailyLoginGiftExpiredCredits,
      ),
      todayActiveUsers,
      activeVipUsers: toNumber(userStats?.activeVipUsers),
      expiredVipUsers: toNumber(userStats?.expiredVipUsers),
      freeUsers: toNumber(userStats?.freeUsers),
      recentlyActiveUsers: toNumber(recentlyActiveStats?.recentlyActiveUsers),
      totalAvailableCredits: toNumber(walletStats?.totalAvailableCredits),
      totalRechargedCredits: toNumber(walletStats?.totalRechargedCredits),
      totalConsumedCredits: toNumber(walletStats?.totalConsumedCredits),
    } satisfies SuperadminMetrics
  })
}

async function getCandidateUserIds(input: {
  email?: string
  pageSize: number
}) {
  const email = input.email?.trim().toLowerCase()
  const candidateLimit = Math.max(input.pageSize * 3, 100)

  if (email) {
    const rows = await db
      .select({ userId: users.id })
      .from(users)
      .where(like(users.email, `%${email}%`))
      .orderBy(desc(users.createdAt))
      .limit(candidateLimit)

    return rows.map((row) => row.userId)
  }

  const [newUsers, activeSessions, activeGenerations, activeOrders] =
    await Promise.all([
      db
        .select({ userId: users.id })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(candidateLimit),
      db
        .select({
          userId: userSessions.userId,
          lastSeenAt: sql<string | null>`max(${userSessions.lastSeenAt})`,
        })
        .from(userSessions)
        .groupBy(userSessions.userId)
        .orderBy(desc(sql`max(${userSessions.lastSeenAt})`))
        .limit(candidateLimit),
      db
        .select({
          userId: generationRecords.userId,
          lastGeneratedAt: sql<string | null>`max(${generationRecords.createdAt})`,
        })
        .from(generationRecords)
        .groupBy(generationRecords.userId)
        .orderBy(desc(sql`max(${generationRecords.createdAt})`))
        .limit(candidateLimit),
      db
        .select({
          userId: orders.userId,
          lastPaidAt: sql<string | null>`max(coalesce(${orders.paidAt}, ${orders.createdAt}))`,
        })
        .from(orders)
        .groupBy(orders.userId)
        .orderBy(desc(sql`max(coalesce(${orders.paidAt}, ${orders.createdAt}))`))
        .limit(candidateLimit),
    ])

  return [
    ...new Set([
      ...activeSessions.map((row) => row.userId),
      ...activeGenerations.map((row) => row.userId),
      ...activeOrders.map((row) => row.userId),
      ...newUsers.map((row) => row.userId),
    ]),
  ].slice(0, candidateLimit)
}

async function listSuperadminUserUsage(input?: {
  email?: string
  pageSize?: number
  sort?: SuperadminUserSort
}) {
  const pageSize = Math.min(Math.max(input?.pageSize ?? 50, 1), 100)
  const sort = input?.sort ?? "recent"
  const email = input?.email?.trim().toLowerCase() || ""
  const cacheKey = `superadmin:users:v1:${pageSize}:${sort}:${email}`

  return withSuperadminCache(cacheKey, 30_000, async () => {
    const candidateUserIds = await getCandidateUserIds({ email, pageSize })
    if (!candidateUserIds.length) return []

    const userConditions: SQL[] = [inArray(users.id, candidateUserIds)]
    if (email) {
      userConditions.push(like(users.email, `%${email}%`))
    }

    const [userRows, walletRows, orderRows, generationRows, sessionRows] =
      await Promise.all([
        db
          .select({
            id: users.id,
            userNo: users.userNo,
            email: users.email,
            name: users.name,
            role: users.role,
            status: users.status,
            vipTier: users.vipTier,
            vipExpireAt: users.vipExpireAt,
            registeredAt: users.createdAt,
            lastLoginAt: users.lastLoginAt,
          })
          .from(users)
          .where(and(...userConditions)),
        db
          .select({
            userId: wallets.userId,
            availableCredits: wallets.availableCredits,
            dailyGiftCredits: wallets.dailyGiftCredits,
            dailyGiftDate: wallets.dailyGiftDate,
            totalRechargedCredits: wallets.totalRechargedCredits,
            totalConsumedCredits: wallets.totalConsumedCredits,
          })
          .from(wallets)
          .where(inArray(wallets.userId, candidateUserIds)),
        db
          .select({
            userId: orders.userId,
            totalOrders: count(),
            paidOrders: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then 1 else 0 end), 0)`,
            paidAmountFen: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then ${orders.amountFen} else 0 end), 0)`,
            lastPaidAt: sql<string | null>`max(case when ${orders.status} = 'paid' then coalesce(${orders.paidAt}, ${orders.createdAt}) else null end)`,
          })
          .from(orders)
          .where(inArray(orders.userId, candidateUserIds))
          .groupBy(orders.userId),
        db
          .select({
            userId: generationRecords.userId,
            total: count(),
            success: sql<number>`coalesce(sum(case when ${generationRecords.status} = 'success' then 1 else 0 end), 0)`,
            failed: sql<number>`coalesce(sum(case when ${generationRecords.status} = 'failed' then 1 else 0 end), 0)`,
            processing: sql<number>`coalesce(sum(case when ${generationRecords.status} in ('queued', 'processing') then 1 else 0 end), 0)`,
            totalCostCredits: sql<number>`coalesce(sum(${generationRecords.costCredits}), 0)`,
            lastGeneratedAt: sql<string | null>`max(${generationRecords.createdAt})`,
          })
          .from(generationRecords)
          .where(inArray(generationRecords.userId, candidateUserIds))
          .groupBy(generationRecords.userId),
        db
          .select({
            userId: userSessions.userId,
            lastSeenAt: sql<string | null>`max(${userSessions.lastSeenAt})`,
          })
          .from(userSessions)
          .where(inArray(userSessions.userId, candidateUserIds))
          .groupBy(userSessions.userId),
      ])

    const walletByUserId = new Map(
      walletRows.map((row) => [row.userId, row] as const),
    )
    const ordersByUserId = new Map(
      orderRows.map((row) => [row.userId, row] as const),
    )
    const generationsByUserId = new Map(
      generationRows.map((row) => [row.userId, row] as const),
    )
    const sessionsByUserId = new Map(
      sessionRows.map((row) => [row.userId, row] as const),
    )

    const mapped = userRows.map((user) => {
      const wallet = walletByUserId.get(user.id)
      const order = ordersByUserId.get(user.id)
      const generation = generationsByUserId.get(user.id)
      const session = sessionsByUserId.get(user.id)
      const lastSeenAt = session?.lastSeenAt ?? null
      const lastPaidAt = order?.lastPaidAt ?? null
      const lastGeneratedAt = generation?.lastGeneratedAt ?? null
      const availableCredits = toNumber(wallet?.availableCredits)
      const dailyGiftCredits = Math.min(
        toNumber(wallet?.dailyGiftCredits),
        availableCredits,
      )
      const recentActivityAt = latestDate(
        lastSeenAt,
        lastGeneratedAt,
        lastPaidAt,
        user.registeredAt,
      )

      return {
        userId: String(user.id),
        userNo: user.userNo,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        vipTier: user.vipTier,
        vipExpireAt: user.vipExpireAt,
        isVipActive: user.vipTier !== "free" && isFutureTime(user.vipExpireAt),
        registeredAt: user.registeredAt,
        lastLoginAt: user.lastLoginAt,
        lastSeenAt,
        recentActivityAt,
        wallet: {
          availableCredits,
          dailyGiftCredits,
          longTermCredits: Math.max(0, availableCredits - dailyGiftCredits),
          dailyGiftDate: wallet?.dailyGiftDate ?? null,
          totalRechargedCredits: toNumber(wallet?.totalRechargedCredits),
          totalConsumedCredits: toNumber(wallet?.totalConsumedCredits),
        },
        orders: {
          totalOrders: toNumber(order?.totalOrders),
          paidOrders: toNumber(order?.paidOrders),
          paidAmountFen: toNumber(order?.paidAmountFen),
          lastPaidAt,
        },
        generations: {
          total: toNumber(generation?.total),
          success: toNumber(generation?.success),
          failed: toNumber(generation?.failed),
          processing: toNumber(generation?.processing),
          totalCostCredits: toNumber(generation?.totalCostCredits),
          lastGeneratedAt,
        },
      } satisfies SuperadminUserUsage
    })

    mapped.sort((a, b) => {
      if (sort === "revenue") {
        return b.orders.paidAmountFen - a.orders.paidAmountFen
      }
      if (sort === "generations") {
        return b.generations.total - a.generations.total
      }
      return toTimestamp(b.recentActivityAt) - toTimestamp(a.recentActivityAt)
    })

    return mapped.slice(0, pageSize)
  })
}

async function listRecentOrders() {
  return withSuperadminCache("superadmin:recent-orders:v1", 15_000, async () => {
    const rows = await db
      .select({
        id: orders.id,
        orderNo: orders.orderNo,
        userId: orders.userId,
        email: users.email,
        orderType: orders.orderType,
        status: orders.status,
        amountFen: orders.amountFen,
        payChannel: orders.payChannel,
        createdAt: orders.createdAt,
        paidAt: orders.paidAt,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .orderBy(desc(orders.createdAt))
      .limit(10)

    return rows.map(
      (row) =>
        ({
          ...row,
          id: String(row.id),
          userId: String(row.userId),
          amountFen: toNumber(row.amountFen),
        }) satisfies SuperadminRecentOrder,
    )
  })
}

async function listRecentGenerations() {
  return withSuperadminCache("superadmin:recent-generations:success:v2", 15_000, async () => {
    const rows = await db
      .select({
        id: generationRecords.id,
        generationNo: generationRecords.generationNo,
        userId: generationRecords.userId,
        email: users.email,
        topic: generationRecords.topic,
        style: generationRecords.style,
        provider: generationRecords.provider,
        costCredits: generationRecords.costCredits,
        status: generationRecords.status,
        imageUrl: sql<string | null>`coalesce(${generationRecords.watermarkedImageUrl}, ${generationRecords.imageUrl})`,
        errorMessage: generationRecords.errorMessage,
        createdAt: generationRecords.createdAt,
      })
      .from(generationRecords)
      .innerJoin(users, eq(users.id, generationRecords.userId))
      .where(eq(generationRecords.status, "success"))
      .orderBy(desc(generationRecords.createdAt))
      .limit(10)

    return rows.map(
      (row) =>
        ({
          ...row,
          id: String(row.id),
          userId: String(row.userId),
          costCredits: toNumber(row.costCredits),
        }) satisfies SuperadminRecentGeneration,
    )
  })
}

export async function getSuperadminOverview(input?: {
  email?: string
  pageSize?: number
  sort?: SuperadminUserSort
}) {
  const pageSize = Math.min(Math.max(input?.pageSize ?? 50, 1), 100)
  const email = input?.email?.trim().toLowerCase() || ""
  const sort = input?.sort ?? "recent"
  const cacheKey = `superadmin:overview:v1:${pageSize}:${sort}:${email}`

  return withSuperadminCache(cacheKey, 15_000, async () => {
    const [metrics, userUsage, recentOrders, recentGenerations] =
      await Promise.all([
        getSuperadminMetrics(),
        listSuperadminUserUsage({ email, pageSize, sort }),
        listRecentOrders(),
        listRecentGenerations(),
      ])

    return {
      metrics,
      users: userUsage,
      recentOrders,
      recentGenerations,
      recentFailedGenerations: [],
      generatedAt: nowIso(),
    } satisfies SuperadminOverview
  })
}
