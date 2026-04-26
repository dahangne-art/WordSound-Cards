import "server-only"

import { and, desc, eq, like, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { redemptionCodes, redemptionRecords, users } from "@/src/server/db/schema"
import {
  createHumanCode,
  createRedemptionRecordNo,
} from "@/src/server/utils/id"
import { isFutureTime, isPastTime, nowIso } from "@/src/server/utils/time"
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

    const rewardType = normalizeRewardType(code.rewardType)
    assertRewardConfig({
      rewardType,
      rewardCredits: code.rewardCredits,
      rewardVipDays: code.rewardVipDays,
    })
    const rewardCredits =
      rewardType === "credits" || rewardType === "mixed" ? code.rewardCredits : 0
    const rewardVipDays =
      rewardType === "vip_days" || rewardType === "mixed" ? code.rewardVipDays : 0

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
  const offset = Math.max(page - 1, 0) * pageSize
  const rows = await db
    .select()
    .from(redemptionRecords)
    .where(eq(redemptionRecords.userId, userId))
    .orderBy(desc(redemptionRecords.createdAt))
    .limit(pageSize)
    .offset(offset)

  return rows.map(serializeRedemptionRecord)
}

export async function listAdminRedemptionCodes(filters?: {
  code?: string
  status?: string
  rewardType?: string
  page?: number
  pageSize?: number
}) {
  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = Math.max(page - 1, 0) * pageSize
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

  return db
    .select()
    .from(redemptionCodes)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(redemptionCodes.createdAt))
    .limit(pageSize)
    .offset(offset)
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
  assertRewardConfig(input)
  const now = nowIso()
  const code = input.code?.trim()
    ? normalizeRedemptionCode(input.code)
    : await createUniqueRedemptionCode(db)

  await db.insert(redemptionCodes).values({
    code,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    status: "active",
    rewardType: input.rewardType,
    rewardCredits: input.rewardCredits,
    rewardVipDays: input.rewardVipDays,
    maxUses: input.maxUses ?? null,
    usedCount: 0,
    perUserLimit: input.perUserLimit,
    startsAt: input.startsAt ?? null,
    expiresAt: input.expiresAt ?? null,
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

export async function createCreditRedemptionCodes(input: {
  quantity: number
  rewardCredits: number
  adminUserId: number
}) {
  const quantity = Math.max(1, Math.min(500, input.quantity))
  assertRewardConfig({
    rewardType: "credits",
    rewardCredits: input.rewardCredits,
    rewardVipDays: 0,
  })

  return db.transaction(async (tx) => {
    const now = nowIso()
    const createdCodes: Array<typeof redemptionCodes.$inferSelect> = []

    for (let index = 0; index < quantity; index += 1) {
      const code = await createUniqueRedemptionCode(tx)
      await tx.insert(redemptionCodes).values({
        code,
        name: `积分兑换码 ${input.rewardCredits}`,
        description: `批量生成，每个兑换码 ${input.rewardCredits} credits`,
        status: "active",
        rewardType: "credits",
        rewardCredits: input.rewardCredits,
        rewardVipDays: 0,
        maxUses: 1,
        usedCount: 0,
        perUserLimit: 1,
        startsAt: null,
        expiresAt: null,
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
  const [existing] = await db
    .select()
    .from(redemptionCodes)
    .where(eq(redemptionCodes.id, id))
    .limit(1)

  if (!existing) {
    throw new Error("兑换码不存在")
  }

  assertRewardConfig({
    rewardType: input.rewardType ?? existing.rewardType,
    rewardCredits: input.rewardCredits ?? existing.rewardCredits,
    rewardVipDays: input.rewardVipDays ?? existing.rewardVipDays,
  })

  await db
    .update(redemptionCodes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.rewardType !== undefined ? { rewardType: input.rewardType } : {}),
      ...(input.rewardCredits !== undefined
        ? { rewardCredits: input.rewardCredits }
        : {}),
      ...(input.rewardVipDays !== undefined
        ? { rewardVipDays: input.rewardVipDays }
        : {}),
      ...(input.maxUses !== undefined ? { maxUses: input.maxUses } : {}),
      ...(input.perUserLimit !== undefined ? { perUserLimit: input.perUserLimit } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(redemptionCodes.id, id))
}

export async function listAdminRedemptionRecords(filters?: {
  code?: string
  userEmail?: string
  page?: number
  pageSize?: number
}) {
  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = Math.max(page - 1, 0) * pageSize
  const conditions = []

  if (filters?.code?.trim()) {
    conditions.push(like(redemptionRecords.code, `%${filters.code.trim().toUpperCase()}%`))
  }
  if (filters?.userEmail?.trim()) {
    conditions.push(like(users.email, `%${filters.userEmail.trim().toLowerCase()}%`))
  }

  return db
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
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(redemptionRecords.createdAt))
    .limit(pageSize)
    .offset(offset)
}
