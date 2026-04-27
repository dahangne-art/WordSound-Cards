import "server-only"

import { and, count, desc, eq, like, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { redemptionCodes, redemptionRecords, users } from "@/src/server/db/schema"
import {
  createHumanCode,
  createRedemptionRecordNo,
} from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import {
  isFutureTime,
  isPastTime,
  nowIso,
  parseStoredDateTime,
  toBeijingSqlDateTime,
} from "@/src/server/utils/time"
import { applyWalletChange, getWalletSummary } from "@/src/server/services/wallet-service"
import {
  grantMembershipBenefit,
  normalizeVipState,
} from "@/src/server/services/membership-service"
import { getUserById } from "@/src/server/services/user-service"

type Executor = any

export type RedemptionRewardType = "credits" | "vip_days" | "mixed"

export function normalizeRedemptionCode(code: string) {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, "")
  if (!normalized) return ""
  if (!/^[A-Z0-9_-]{3,64}$/.test(normalized)) {
    throw new Error("兑换码格式不正确")
  }
  return normalized
}

function normalizeRewardType(value: string): RedemptionRewardType {
  if (value === "vip_days") return "vip_days"
  if (value === "mixed") return "mixed"
  if (value === "credits") return "credits"
  throw new Error("兑换码权益类型不正确")
}

function assertRewardConfig(input: {
  rewardType: string
  rewardCredits: number
  rewardVipDays: number
}) {
  const rewardType = normalizeRewardType(input.rewardType)
  if (rewardType === "credits" && input.rewardCredits <= 0) {
    throw new Error("credits 兑换码必须配置赠送积分")
  }
  if (rewardType === "vip_days" && input.rewardVipDays <= 0) {
    throw new Error("VIP 兑换码必须配置 VIP 天数")
  }
  if (
    rewardType === "mixed" &&
    (input.rewardCredits <= 0 || input.rewardVipDays <= 0)
  ) {
    throw new Error("组合兑换码必须同时配置 credits 和 VIP 天数")
  }
}

function assertNonNegativeInteger(value: number, label: string) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label}必须是大于等于 0 的整数`)
  }
}

function assertPositiveInteger(value: number, label: string) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label}必须大于 0`)
  }
}

function normalizeOptionalPositiveInteger(value: number | null | undefined, label: string) {
  if (value == null) return null
  assertPositiveInteger(value, label)
  return value
}

function normalizeOptionalDateTime(value?: string | null) {
  const trimmed = value?.trim() ?? ""
  if (!trimmed) return null

  const parsed = parseStoredDateTime(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("兑换码时间格式不正确")
  }

  return toBeijingSqlDateTime(parsed)
}

function assertValidTimeWindow(startsAt: string | null, expiresAt: string | null) {
  if (!startsAt || !expiresAt) return

  const start = parseStoredDateTime(startsAt).getTime()
  const end = parseStoredDateTime(expiresAt).getTime()

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error("兑换码时间格式不正确")
  }
  if (end <= start) {
    throw new Error("过期时间必须晚于生效时间")
  }
}

function normalizeRewardValues(input: {
  rewardType: string
  rewardCredits: number
  rewardVipDays: number
}) {
  const rewardType = normalizeRewardType(input.rewardType)
  assertNonNegativeInteger(input.rewardCredits, "赠送积分")
  assertNonNegativeInteger(input.rewardVipDays, "VIP 天数")

  const rewardCredits =
    rewardType === "credits" || rewardType === "mixed" ? input.rewardCredits : 0
  const rewardVipDays =
    rewardType === "vip_days" || rewardType === "mixed" ? input.rewardVipDays : 0

  assertRewardConfig({
    rewardType,
    rewardCredits,
    rewardVipDays,
  })

  return {
    rewardType,
    rewardCredits,
    rewardVipDays,
  }
}

function formatRewardText(input: { rewardCredits: number; rewardVipDays: number }) {
  const parts = []
  if (input.rewardVipDays > 0) parts.push(`VIP ${input.rewardVipDays} 天`)
  if (input.rewardCredits > 0) parts.push(`${input.rewardCredits} credits`)
  return parts.join(" + ") || "权益"
}

async function createUniqueRedemptionCode(executor: Executor, length = 10) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createHumanCode(length)
    const [existing] = await executor
      .select({ id: redemptionCodes.id })
      .from(redemptionCodes)
      .where(eq(redemptionCodes.code, code))
      .limit(1)

    if (!existing) return code
  }

  throw new Error("兑换码生成失败，请重试")
}

function assertCodeUsable(code: typeof redemptionCodes.$inferSelect) {
  if (code.status !== "active") {
    throw new Error("兑换码已停用")
  }
  if (code.startsAt && isFutureTime(code.startsAt)) {
    throw new Error("兑换码尚未生效")
  }
  if (code.expiresAt && isPastTime(code.expiresAt)) {
    throw new Error("兑换码已过期")
  }
  if (code.maxUses !== null && code.usedCount >= code.maxUses) {
    throw new Error("兑换码使用次数已满")
  }
}

function serializeRedemptionRecord(record: typeof redemptionRecords.$inferSelect) {
  return {
    id: String(record.id),
    recordNo: record.recordNo,
    redemptionCodeId: String(record.redemptionCodeId),
    code: record.code,
    userId: String(record.userId),
    rewardCredits: record.rewardCredits,
    rewardVipDays: record.rewardVipDays,
    ledgerId: record.ledgerId === null ? null : String(record.ledgerId),
    membershipGrantId:
      record.membershipGrantId === null ? null : String(record.membershipGrantId),
    requestId: record.requestId,
    createdAt: record.createdAt,
  }
}

export async function redeemCode(input: {
  userId: number
  code: string
  requestId: string
  clientIp?: string | null
}) {
  const normalizedCode = normalizeRedemptionCode(input.code)
  const requestId = input.requestId.trim()

  if (!requestId) {
    throw new Error("缺少兑换请求编号")
  }

  const record = await db.transaction(async (tx) => {
    const [code] = await tx
      .select()
      .from(redemptionCodes)
      .where(eq(redemptionCodes.code, normalizedCode))
      .limit(1)
      .for("update")

    if (!code) {
      throw new Error("兑换码不存在")
    }

    const [existingRequest] = await tx
      .select()
      .from(redemptionRecords)
      .where(
        and(
          eq(redemptionRecords.userId, input.userId),
          eq(redemptionRecords.redemptionCodeId, code.id),
          eq(redemptionRecords.requestId, requestId),
        ),
      )
      .limit(1)

    if (existingRequest) {
      return existingRequest
    }

    assertCodeUsable(code)

    const [usage] = await tx
      .select({
        value: sql<number>`count(*)`,
      })
      .from(redemptionRecords)
      .where(
        and(
          eq(redemptionRecords.userId, input.userId),
          eq(redemptionRecords.redemptionCodeId, code.id),
        ),
      )

    if (Number(usage?.value ?? 0) >= code.perUserLimit) {
      throw new Error("该兑换码已使用")
    }

    const { rewardCredits, rewardVipDays } = normalizeRewardValues({
      rewardType: code.rewardType,
      rewardCredits: code.rewardCredits,
      rewardVipDays: code.rewardVipDays,
    })

    let ledgerId: number | null = null
    if (rewardCredits > 0) {
      const ledger = await applyWalletChange(tx, {
        userId: input.userId,
        changeType: "redemption_code",
        direction: "in",
        credits: rewardCredits,
        remark: `兑换码 ${code.code} 赠送积分`,
      })
      ledgerId = ledger.ledgerId
    }

    let membershipGrantId: number | null = null
    if (rewardVipDays > 0) {
      const grant = await grantMembershipBenefit(tx, {
        userId: input.userId,
        tier: "vip",
        durationDays: rewardVipDays,
        sourceType: "redemption_code",
        sourceId: code.id,
        remark: `兑换码 ${code.code} 赠送 VIP ${rewardVipDays} 天`,
      })
      membershipGrantId = grant.grantId
    }

    const recordNo = createRedemptionRecordNo()
    const now = nowIso()
    await tx.insert(redemptionRecords).values({
      recordNo,
      redemptionCodeId: code.id,
      code: code.code,
      userId: input.userId,
      rewardCredits,
      rewardVipDays,
      ledgerId,
      membershipGrantId,
      requestId,
      clientIp: input.clientIp ?? null,
      createdAt: now,
    })

    await tx
      .update(redemptionCodes)
      .set({
        usedCount: sql`${redemptionCodes.usedCount} + 1`,
        updatedAt: now,
      })
      .where(eq(redemptionCodes.id, code.id))

    const [created] = await tx
      .select()
      .from(redemptionRecords)
      .where(eq(redemptionRecords.recordNo, recordNo))
      .limit(1)

    if (!created) {
      throw new Error("兑换记录创建失败")
    }

    return created
  })

  const user = await getUserById(input.userId)
  const wallet = await getWalletSummary(input.userId)
  const membership = user
    ? normalizeVipState({
        vipTier: user.vipTier,
        vipExpireAt: user.vipExpireAt,
      })
    : null

  return {
    record: serializeRedemptionRecord(record),
    wallet,
    membership,
  }
}

export async function listUserRedemptionRecords(userId: number, page = 1, pageSize = 20) {
  const pagination = normalizePagination({ page, pageSize })
  const where = eq(redemptionRecords.userId, userId)
  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(redemptionRecords)
      .where(where)
      .orderBy(desc(redemptionRecords.createdAt))
      .limit(pagination.pageSize)
      .offset(pagination.offset),
    db.select({ total: count() }).from(redemptionRecords).where(where),
  ])

  return {
    items: rows.map(serializeRedemptionRecord),
    pagination: buildPaginationMeta({
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function listAdminRedemptionCodes(filters?: {
  code?: string
  status?: string
  rewardType?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []

  if (filters?.code?.trim()) {
    conditions.push(like(redemptionCodes.code, `%${filters.code.trim().toUpperCase()}%`))
  }
  if (filters?.status?.trim()) {
    conditions.push(eq(redemptionCodes.status, filters.status.trim()))
  }
  if (filters?.rewardType?.trim()) {
    conditions.push(eq(redemptionCodes.rewardType, filters.rewardType.trim()))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(redemptionCodes)
      .where(where)
      .orderBy(desc(redemptionCodes.createdAt))
      .limit(pageSize)
      .offset(offset),
    db.select({ total: count() }).from(redemptionCodes).where(where),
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

export async function createRedemptionCode(input: {
  code?: string | null
  name: string
  description?: string | null
  rewardType: RedemptionRewardType
  rewardCredits: number
  rewardVipDays: number
  maxUses?: number | null
  perUserLimit: number
  startsAt?: string | null
  expiresAt?: string | null
  adminUserId: number
}) {
  const { rewardType, rewardCredits, rewardVipDays } = normalizeRewardValues(input)
  const maxUses = normalizeOptionalPositiveInteger(input.maxUses, "总可兑换次数")
  assertPositiveInteger(input.perUserLimit, "每用户限制")
  const startsAt = normalizeOptionalDateTime(input.startsAt)
  const expiresAt = normalizeOptionalDateTime(input.expiresAt)
  assertValidTimeWindow(startsAt, expiresAt)

  const now = nowIso()
  const code = input.code?.trim()
    ? normalizeRedemptionCode(input.code)
    : await createUniqueRedemptionCode(db)

  await db.insert(redemptionCodes).values({
    code,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    status: "active",
    rewardType,
    rewardCredits,
    rewardVipDays,
    maxUses,
    usedCount: 0,
    perUserLimit: input.perUserLimit,
    startsAt,
    expiresAt,
    createdByAdminUserId: input.adminUserId,
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await db
    .select()
    .from(redemptionCodes)
    .where(eq(redemptionCodes.code, code))
    .limit(1)

  if (!created) {
    throw new Error("兑换码创建失败")
  }

  return created
}

export async function createRedemptionCodes(input: {
  quantity: number
  rewardType: RedemptionRewardType
  rewardCredits: number
  rewardVipDays: number
  maxUses?: number | null
  perUserLimit: number
  startsAt?: string | null
  expiresAt?: string | null
  adminUserId: number
}) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 500) {
    throw new Error("生成数量必须在 1 到 500 之间")
  }

  const { rewardType, rewardCredits, rewardVipDays } = normalizeRewardValues(input)
  const maxUses = normalizeOptionalPositiveInteger(input.maxUses, "总可兑换次数")
  assertPositiveInteger(input.perUserLimit, "每用户限制")
  const startsAt = normalizeOptionalDateTime(input.startsAt)
  const expiresAt = normalizeOptionalDateTime(input.expiresAt)
  assertValidTimeWindow(startsAt, expiresAt)
  const rewardText = formatRewardText({ rewardCredits, rewardVipDays })

  return db.transaction(async (tx) => {
    const now = nowIso()
    const createdCodes: Array<typeof redemptionCodes.$inferSelect> = []

    for (let index = 0; index < input.quantity; index += 1) {
      const code = await createUniqueRedemptionCode(tx)
      await tx.insert(redemptionCodes).values({
        code,
        name: `${rewardText}兑换码`,
        description: `批量生成，每个兑换码可兑换 ${rewardText}`,
        status: "active",
        rewardType,
        rewardCredits,
        rewardVipDays,
        maxUses,
        usedCount: 0,
        perUserLimit: input.perUserLimit,
        startsAt,
        expiresAt,
        createdByAdminUserId: input.adminUserId,
        createdAt: now,
        updatedAt: now,
      })

      const [created] = await tx
        .select()
        .from(redemptionCodes)
        .where(eq(redemptionCodes.code, code))
        .limit(1)

      if (!created) {
        throw new Error("兑换码创建失败")
      }

      createdCodes.push(created)
    }

    return createdCodes
  })
}

export async function createCreditRedemptionCodes(input: {
  quantity: number
  rewardCredits: number
  adminUserId: number
}) {
  return createRedemptionCodes({
    quantity: input.quantity,
    rewardType: "credits",
    rewardCredits: input.rewardCredits,
    rewardVipDays: 0,
    maxUses: 1,
    perUserLimit: 1,
    startsAt: null,
    expiresAt: null,
    adminUserId: input.adminUserId,
  })
}

export async function updateRedemptionCode(
  id: number,
  input: Partial<{
    name: string
    description: string | null
    status: string
    rewardType: RedemptionRewardType
    rewardCredits: number
    rewardVipDays: number
    maxUses: number | null
    perUserLimit: number
    startsAt: string | null
    expiresAt: string | null
  }>,
) {
  assertPositiveInteger(id, "兑换码 ID")

  const [existing] = await db
    .select()
    .from(redemptionCodes)
    .where(eq(redemptionCodes.id, id))
    .limit(1)

  if (!existing) {
    throw new Error("兑换码不存在")
  }

  const rewardChanged =
    input.rewardType !== undefined ||
    input.rewardCredits !== undefined ||
    input.rewardVipDays !== undefined
  const reward = normalizeRewardValues({
    rewardType: input.rewardType ?? existing.rewardType,
    rewardCredits: input.rewardCredits ?? existing.rewardCredits,
    rewardVipDays: input.rewardVipDays ?? existing.rewardVipDays,
  })
  const maxUses =
    input.maxUses === undefined
      ? undefined
      : normalizeOptionalPositiveInteger(input.maxUses, "总可兑换次数")
  if (maxUses !== undefined && maxUses !== null && maxUses < existing.usedCount) {
    throw new Error("总可兑换次数不能小于已使用次数")
  }
  if (input.perUserLimit !== undefined) {
    assertPositiveInteger(input.perUserLimit, "每用户限制")
  }

  const startsAt =
    input.startsAt === undefined
      ? existing.startsAt
      : normalizeOptionalDateTime(input.startsAt)
  const expiresAt =
    input.expiresAt === undefined
      ? existing.expiresAt
      : normalizeOptionalDateTime(input.expiresAt)
  assertValidTimeWindow(startsAt, expiresAt)

  await db
    .update(redemptionCodes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(rewardChanged
        ? {
            rewardType: reward.rewardType,
            rewardCredits: reward.rewardCredits,
            rewardVipDays: reward.rewardVipDays,
          }
        : {}),
      ...(maxUses !== undefined ? { maxUses } : {}),
      ...(input.perUserLimit !== undefined ? { perUserLimit: input.perUserLimit } : {}),
      ...(input.startsAt !== undefined ? { startsAt } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(redemptionCodes.id, id))

  const [updated] = await db
    .select()
    .from(redemptionCodes)
    .where(eq(redemptionCodes.id, id))
    .limit(1)

  if (!updated) {
    throw new Error("兑换码更新失败")
  }

  return updated
}

export async function listAdminRedemptionRecords(filters?: {
  code?: string
  userEmail?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []

  if (filters?.code?.trim()) {
    conditions.push(like(redemptionRecords.code, `%${filters.code.trim().toUpperCase()}%`))
  }
  if (filters?.userEmail?.trim()) {
    conditions.push(like(users.email, `%${filters.userEmail.trim().toLowerCase()}%`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: redemptionRecords.id,
        recordNo: redemptionRecords.recordNo,
        code: redemptionRecords.code,
        userId: redemptionRecords.userId,
        email: users.email,
        rewardCredits: redemptionRecords.rewardCredits,
        rewardVipDays: redemptionRecords.rewardVipDays,
        ledgerId: redemptionRecords.ledgerId,
        membershipGrantId: redemptionRecords.membershipGrantId,
        requestId: redemptionRecords.requestId,
        clientIp: redemptionRecords.clientIp,
        createdAt: redemptionRecords.createdAt,
      })
      .from(redemptionRecords)
      .innerJoin(users, eq(users.id, redemptionRecords.userId))
      .where(where)
      .orderBy(desc(redemptionRecords.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(redemptionRecords)
      .innerJoin(users, eq(users.id, redemptionRecords.userId))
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
