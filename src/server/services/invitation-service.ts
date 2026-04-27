import "server-only"

import { and, count, desc, eq, like, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"

import {
  CREDIT_UNIT_PRICE_FEN,
  DEFAULT_INVITEE_REWARD_CREDITS,
  DEFAULT_INVITER_REWARD_CREDITS,
  INVITER_RECHARGE_REBATE_RATE_BPS,
  LEGACY_DEFAULT_INVITER_REWARD_CREDITS,
} from "@/src/server/config/business"
import { db } from "@/src/server/db"
import {
  invitationCodes,
  invitationRebateRecords,
  invitationRecords,
  orders,
  users,
} from "@/src/server/db/schema"
import {
  createHumanCode,
  createInvitationRebateRecordNo,
  createInvitationRecordNo,
} from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { isFutureTime, isPastTime, nowIso } from "@/src/server/utils/time"
import { applyWalletChange } from "@/src/server/services/wallet-service"

type Executor = any
const USER_INVITATION_CODE_NAME = "用户邀请码"

type RechargeRebateSkipReason =
  | "unsupported_order_type"
  | "already_rewarded"
  | "invitee_not_found"
  | "no_inviter"
  | "inviter_inactive"
  | "zero_rebate"

export type RechargeRebateApplyResult =
  | {
      applied: false
      reason: RechargeRebateSkipReason
    }
  | {
      applied: true
      inviterUserId: number
      inviteeUserId: number
      rebateAmountFen: number
      rebateCredits: number
      ledgerId: number
    }

export type InvitationApplyResult =
  | {
      applied: false
    }
  | {
      applied: true
      inviteCode: string
      inviteeRewardCredits: number
      inviterRewardCredits: number
      inviterUserId: number | null
    }

export function normalizeInviteCode(code: string) {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, "")
  if (!normalized) return ""
  if (!/^[A-Z0-9_-]{4,32}$/.test(normalized)) {
    throw new Error("邀请码格式不正确")
  }
  return normalized
}

function normalizeInviteCodeSearch(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "")
}

function maskEmail(email?: string | null) {
  if (!email) return "-"
  const [name, domain] = email.split("@")
  if (!domain) return email
  const head = name.slice(0, 1)
  return `${head}***@${domain}`
}

function shouldUpgradeUserInvitationDefaultReward(
  code: typeof invitationCodes.$inferSelect,
) {
  return (
    code.ownerUserId !== null &&
    code.name === USER_INVITATION_CODE_NAME &&
    code.inviterRewardCredits === LEGACY_DEFAULT_INVITER_REWARD_CREDITS &&
    DEFAULT_INVITER_REWARD_CREDITS > LEGACY_DEFAULT_INVITER_REWARD_CREDITS
  )
}

async function upgradeUserInvitationDefaultRewardIfNeeded(
  executor: Executor,
  code: typeof invitationCodes.$inferSelect,
  now = nowIso(),
) {
  if (!shouldUpgradeUserInvitationDefaultReward(code)) {
    return code
  }

  await executor
    .update(invitationCodes)
    .set({
      inviterRewardCredits: DEFAULT_INVITER_REWARD_CREDITS,
      updatedAt: now,
    })
    .where(eq(invitationCodes.id, code.id))

  return {
    ...code,
    inviterRewardCredits: DEFAULT_INVITER_REWARD_CREDITS,
    updatedAt: now,
  }
}

function calculateRechargeRebate(input: {
  amountFen: number
  rateBps: number
  creditUnitPriceFen: number
}) {
  const rebateAmountFen = Math.floor((input.amountFen * input.rateBps) / 10000)
  const rebateCredits = Math.floor(rebateAmountFen / input.creditUnitPriceFen)

  return {
    rebateAmountFen,
    rebateCredits,
  }
}

export async function createUniqueInviteCode(executor: Executor, length = 8) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createHumanCode(length)
    const [existingCode] = await executor
      .select({ id: invitationCodes.id })
      .from(invitationCodes)
      .where(eq(invitationCodes.code, code))
      .limit(1)

    if (existingCode) continue

    const [existingUser] = await executor
      .select({ id: users.id })
      .from(users)
      .where(eq(users.inviteCode, code))
      .limit(1)

    if (!existingUser) return code
  }

  throw new Error("邀请码生成失败，请重试")
}

async function ensureInvitationCodeRowForUser(
  executor: Executor,
  input: {
    userId: number
    code: string
    now: string
  },
) {
  const [existing] = await executor
    .select()
    .from(invitationCodes)
    .where(eq(invitationCodes.code, input.code))
    .limit(1)

  if (existing) {
    return upgradeUserInvitationDefaultRewardIfNeeded(
      executor,
      existing,
      input.now,
    )
  }

  await executor.insert(invitationCodes).values({
    code: input.code,
    ownerUserId: input.userId,
    name: USER_INVITATION_CODE_NAME,
    status: "active",
    inviteeRewardCredits: DEFAULT_INVITEE_REWARD_CREDITS,
    inviterRewardCredits: DEFAULT_INVITER_REWARD_CREDITS,
    maxUses: null,
    usedCount: 0,
    startsAt: null,
    expiresAt: null,
    createdByAdminUserId: null,
    createdAt: input.now,
    updatedAt: input.now,
  })

  const [created] = await executor
    .select()
    .from(invitationCodes)
    .where(eq(invitationCodes.code, input.code))
    .limit(1)

  if (!created) {
    throw new Error("邀请码初始化失败")
  }

  return created
}

export async function ensureUserInviteCode(userId: number) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for("update")

    if (!user) {
      throw new Error("用户不存在")
    }

    const now = nowIso()
    if (user.inviteCode) {
      await ensureInvitationCodeRowForUser(tx, {
        userId,
        code: user.inviteCode,
        now,
      })
      return user.inviteCode
    }

    const code = await createUniqueInviteCode(tx)
    await tx
      .update(users)
      .set({
        inviteCode: code,
        updatedAt: now,
      })
      .where(eq(users.id, userId))

    await ensureInvitationCodeRowForUser(tx, {
      userId,
      code,
      now,
    })

    return code
  })
}

export async function createOwnedInvitationCode(
  executor: Executor,
  input: {
    ownerUserId: number
    code?: string | null
    now?: string
  },
) {
  const now = input.now ?? nowIso()
  const code = input.code?.trim()
    ? normalizeInviteCode(input.code)
    : await createUniqueInviteCode(executor)

  await executor.insert(invitationCodes).values({
    code,
    ownerUserId: input.ownerUserId,
    name: USER_INVITATION_CODE_NAME,
    status: "active",
    inviteeRewardCredits: DEFAULT_INVITEE_REWARD_CREDITS,
    inviterRewardCredits: DEFAULT_INVITER_REWARD_CREDITS,
    maxUses: null,
    usedCount: 0,
    startsAt: null,
    expiresAt: null,
    createdByAdminUserId: null,
    createdAt: now,
    updatedAt: now,
  })

  return code
}

function assertInvitationCodeUsable(code: typeof invitationCodes.$inferSelect) {
  if (code.status !== "active") {
    throw new Error("邀请码已停用")
  }
  if (code.startsAt && isFutureTime(code.startsAt)) {
    throw new Error("邀请码尚未生效")
  }
  if (code.expiresAt && isPastTime(code.expiresAt)) {
    throw new Error("邀请码已过期")
  }
  if (code.maxUses !== null && code.usedCount >= code.maxUses) {
    throw new Error("邀请码使用次数已满")
  }
}

export async function applyInvitationOnRegister(
  executor: Executor,
  input: {
    inviteCode?: string | null
    inviteeUserId: number
    inviteeEmail: string
    clientIp?: string | null
  },
): Promise<InvitationApplyResult> {
  const normalizedCode = input.inviteCode
    ? normalizeInviteCode(input.inviteCode)
    : ""

  if (!normalizedCode) {
    return { applied: false }
  }

  const [rawCode] = await executor
    .select()
    .from(invitationCodes)
    .where(eq(invitationCodes.code, normalizedCode))
    .limit(1)
    .for("update")

  if (!rawCode) {
    throw new Error("邀请码不存在或已失效")
  }

  const code = await upgradeUserInvitationDefaultRewardIfNeeded(
    executor,
    rawCode,
  )

  assertInvitationCodeUsable(code)

  if (code.ownerUserId === input.inviteeUserId) {
    throw new Error("不能使用自己的邀请码")
  }

  let inviter: typeof users.$inferSelect | null = null
  if (code.ownerUserId) {
    const [owner] = await executor
      .select()
      .from(users)
      .where(eq(users.id, code.ownerUserId))
      .limit(1)

    if (!owner || owner.status !== "active") {
      throw new Error("邀请码不可用")
    }
    inviter = owner
  }

  const [existingRecord] = await executor
    .select({ id: invitationRecords.id })
    .from(invitationRecords)
    .where(eq(invitationRecords.inviteeUserId, input.inviteeUserId))
    .limit(1)

  if (existingRecord) {
    throw new Error("该用户已绑定邀请关系")
  }

  const now = nowIso()
  await executor
    .update(users)
    .set({
      invitedByUserId: code.ownerUserId ?? null,
      invitedByInviteCodeId: code.id,
      updatedAt: now,
    })
    .where(eq(users.id, input.inviteeUserId))

  let inviteeLedgerId: number | null = null
  if (code.inviteeRewardCredits > 0) {
    const ledger = await applyWalletChange(executor, {
      userId: input.inviteeUserId,
      changeType: "invitee_reward",
      direction: "in",
      credits: code.inviteeRewardCredits,
      remark: `使用邀请码 ${code.code} 注册奖励`,
    })
    inviteeLedgerId = ledger.ledgerId
  }

  let inviterLedgerId: number | null = null
  if (inviter && code.inviterRewardCredits > 0) {
    const ledger = await applyWalletChange(executor, {
      userId: inviter.id,
      changeType: "inviter_reward",
      direction: "in",
      credits: code.inviterRewardCredits,
      remark: `邀请新用户注册奖励：${input.inviteeEmail}`,
    })
    inviterLedgerId = ledger.ledgerId
  }

  await executor.insert(invitationRecords).values({
    recordNo: createInvitationRecordNo(),
    inviteCodeId: code.id,
    inviteCode: code.code,
    inviterUserId: code.ownerUserId ?? null,
    inviteeUserId: input.inviteeUserId,
    inviteeRewardCredits: code.inviteeRewardCredits,
    inviterRewardCredits: code.ownerUserId ? code.inviterRewardCredits : 0,
    inviteeLedgerId,
    inviterLedgerId,
    status: "rewarded",
    clientIp: input.clientIp ?? null,
    createdAt: now,
  })

  await executor
    .update(invitationCodes)
    .set({
      usedCount: sql`${invitationCodes.usedCount} + 1`,
      updatedAt: now,
    })
    .where(eq(invitationCodes.id, code.id))

  return {
    applied: true,
    inviteCode: code.code,
    inviteeRewardCredits: code.inviteeRewardCredits,
    inviterRewardCredits: code.ownerUserId ? code.inviterRewardCredits : 0,
    inviterUserId: code.ownerUserId ?? null,
  }
}

export async function applyRechargeRebateOnPaidOrder(
  executor: Executor,
  order: typeof orders.$inferSelect,
): Promise<RechargeRebateApplyResult> {
  if (order.orderType !== "credit_recharge") {
    return { applied: false, reason: "unsupported_order_type" }
  }

  const [existingRecord] = await executor
    .select({ id: invitationRebateRecords.id })
    .from(invitationRebateRecords)
    .where(eq(invitationRebateRecords.orderId, order.id))
    .limit(1)

  if (existingRecord) {
    return { applied: false, reason: "already_rewarded" }
  }

  const [invitee] = await executor
    .select({
      id: users.id,
      invitedByUserId: users.invitedByUserId,
    })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1)

  if (!invitee) {
    return { applied: false, reason: "invitee_not_found" }
  }

  if (!invitee.invitedByUserId) {
    return { applied: false, reason: "no_inviter" }
  }

  const [inviter] = await executor
    .select({
      id: users.id,
      status: users.status,
    })
    .from(users)
    .where(eq(users.id, invitee.invitedByUserId))
    .limit(1)

  if (!inviter || inviter.status !== "active") {
    return { applied: false, reason: "inviter_inactive" }
  }

  const { rebateAmountFen, rebateCredits } = calculateRechargeRebate({
    amountFen: order.amountFen,
    rateBps: INVITER_RECHARGE_REBATE_RATE_BPS,
    creditUnitPriceFen: CREDIT_UNIT_PRICE_FEN,
  })

  if (rebateCredits <= 0) {
    return { applied: false, reason: "zero_rebate" }
  }

  const ledger = await applyWalletChange(executor, {
    userId: inviter.id,
    changeType: "inviter_recharge_rebate",
    direction: "in",
    credits: rebateCredits,
    relatedOrderId: order.id,
    remark: `被邀请用户订单 ${order.orderNo} 实付金额 20% 返点`,
  })

  const now = nowIso()
  await executor.insert(invitationRebateRecords).values({
    recordNo: createInvitationRebateRecordNo(),
    orderId: order.id,
    orderNo: order.orderNo,
    inviterUserId: inviter.id,
    inviteeUserId: invitee.id,
    baseAmountFen: order.amountFen,
    rebateRateBps: INVITER_RECHARGE_REBATE_RATE_BPS,
    rebateAmountFen,
    creditUnitPriceFen: CREDIT_UNIT_PRICE_FEN,
    rebateCredits,
    ledgerId: ledger.ledgerId,
    status: "rewarded",
    createdAt: now,
  })

  return {
    applied: true,
    inviterUserId: inviter.id,
    inviteeUserId: invitee.id,
    rebateAmountFen,
    rebateCredits,
    ledgerId: ledger.ledgerId,
  }
}

export async function getUserInvitationSummary(
  userId: number,
  origin?: string,
  options?: {
    recordsPage?: number
    rebatePage?: number
    pageSize?: number
  },
) {
  const inviteCode = await ensureUserInviteCode(userId)
  const inviteUrl = origin
    ? `${origin}/login?mode=register&invite=${encodeURIComponent(inviteCode)}`
    : `/login?mode=register&invite=${encodeURIComponent(inviteCode)}`
  const recordsPagination = normalizePagination({
    page: options?.recordsPage,
    pageSize: options?.pageSize,
  })
  const rebatePagination = normalizePagination({
    page: options?.rebatePage,
    pageSize: options?.pageSize,
  })

  const [registrationStats] = await db
    .select({
      invitedCount: sql<number>`count(*)`,
      rewardedCredits: sql<number>`coalesce(sum(${invitationRecords.inviterRewardCredits}), 0)`,
    })
    .from(invitationRecords)
    .where(eq(invitationRecords.inviterUserId, userId))

  const [rebateStats] = await db
    .select({
      rechargeRebateCredits: sql<number>`coalesce(sum(${invitationRebateRecords.rebateCredits}), 0)`,
      rebateCount: count(),
    })
    .from(invitationRebateRecords)
    .where(eq(invitationRebateRecords.inviterUserId, userId))

  const rows = await db
    .select({
      recordNo: invitationRecords.recordNo,
      inviteCode: invitationRecords.inviteCode,
      inviteeEmail: users.email,
      inviteeName: users.name,
      inviterRewardCredits: invitationRecords.inviterRewardCredits,
      createdAt: invitationRecords.createdAt,
    })
    .from(invitationRecords)
    .innerJoin(users, eq(users.id, invitationRecords.inviteeUserId))
    .where(eq(invitationRecords.inviterUserId, userId))
    .orderBy(desc(invitationRecords.createdAt))
    .limit(recordsPagination.pageSize)
    .offset(recordsPagination.offset)

  const rebateRows = await db
    .select({
      recordNo: invitationRebateRecords.recordNo,
      orderNo: invitationRebateRecords.orderNo,
      baseAmountFen: invitationRebateRecords.baseAmountFen,
      rebateAmountFen: invitationRebateRecords.rebateAmountFen,
      rebateCredits: invitationRebateRecords.rebateCredits,
      createdAt: invitationRebateRecords.createdAt,
    })
    .from(invitationRebateRecords)
    .where(eq(invitationRebateRecords.inviterUserId, userId))
    .orderBy(desc(invitationRebateRecords.createdAt))
    .limit(rebatePagination.pageSize)
    .offset(rebatePagination.offset)

  const registrationRewardedCredits = Number(registrationStats?.rewardedCredits ?? 0)
  const rechargeRebateCredits = Number(rebateStats?.rechargeRebateCredits ?? 0)
  const totalRewardedCredits = registrationRewardedCredits + rechargeRebateCredits

  return {
    inviteCode,
    inviteUrl,
    invitedCount: Number(registrationStats?.invitedCount ?? 0),
    rewardedCredits: totalRewardedCredits,
    registrationRewardedCredits,
    rechargeRebateCredits,
    totalRewardedCredits,
    records: rows.map((row) => ({
      recordNo: row.recordNo,
      inviteCode: row.inviteCode,
      inviteeName: row.inviteeName ?? "用户",
      inviteeEmail: maskEmail(row.inviteeEmail),
      inviterRewardCredits: row.inviterRewardCredits,
      createdAt: row.createdAt,
    })),
    recordsPagination: buildPaginationMeta({
      page: recordsPagination.page,
      pageSize: recordsPagination.pageSize,
      total: Number(registrationStats?.invitedCount ?? 0),
    }),
    rechargeRebateRecords: rebateRows.map((row) => ({
      recordNo: row.recordNo,
      orderNo: row.orderNo,
      baseAmountFen: row.baseAmountFen,
      rebateAmountFen: row.rebateAmountFen,
      rebateCredits: row.rebateCredits,
      createdAt: row.createdAt,
    })),
    rechargeRebatePagination: buildPaginationMeta({
      page: rebatePagination.page,
      pageSize: rebatePagination.pageSize,
      total: Number(rebateStats?.rebateCount ?? 0),
    }),
  }
}

export async function listAdminInvitationCodes(filters?: {
  code?: string
  status?: string
  ownerEmail?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []

  if (filters?.code?.trim()) {
    conditions.push(like(invitationCodes.code, `%${normalizeInviteCodeSearch(filters.code)}%`))
  }
  if (filters?.status?.trim()) {
    conditions.push(eq(invitationCodes.status, filters.status.trim()))
  }
  if (filters?.ownerEmail?.trim()) {
    conditions.push(like(users.email, `%${filters.ownerEmail.trim().toLowerCase()}%`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: invitationCodes.id,
        code: invitationCodes.code,
        name: invitationCodes.name,
        status: invitationCodes.status,
        ownerUserId: invitationCodes.ownerUserId,
        ownerEmail: users.email,
        inviteeRewardCredits: invitationCodes.inviteeRewardCredits,
        inviterRewardCredits: invitationCodes.inviterRewardCredits,
        maxUses: invitationCodes.maxUses,
        usedCount: invitationCodes.usedCount,
        startsAt: invitationCodes.startsAt,
        expiresAt: invitationCodes.expiresAt,
        createdAt: invitationCodes.createdAt,
        updatedAt: invitationCodes.updatedAt,
      })
      .from(invitationCodes)
      .leftJoin(users, eq(users.id, invitationCodes.ownerUserId))
      .where(where)
      .orderBy(desc(invitationCodes.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(invitationCodes)
      .leftJoin(users, eq(users.id, invitationCodes.ownerUserId))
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

export async function createAdminInvitationCode(input: {
  code?: string | null
  name?: string | null
  inviteeRewardCredits: number
  inviterRewardCredits: number
  maxUses?: number | null
  startsAt?: string | null
  expiresAt?: string | null
  adminUserId: number
}) {
  const now = nowIso()
  const code = input.code?.trim()
    ? normalizeInviteCode(input.code)
    : await createUniqueInviteCode(db)

  await db.insert(invitationCodes).values({
    code,
    ownerUserId: null,
    name: input.name?.trim() || "渠道邀请码",
    status: "active",
    inviteeRewardCredits: input.inviteeRewardCredits,
    inviterRewardCredits: input.inviterRewardCredits,
    maxUses: input.maxUses ?? null,
    usedCount: 0,
    startsAt: input.startsAt ?? null,
    expiresAt: input.expiresAt ?? null,
    createdByAdminUserId: input.adminUserId,
    createdAt: now,
    updatedAt: now,
  })
}

export async function updateInvitationCode(
  id: number,
  input: Partial<{
    name: string | null
    status: string
    inviteeRewardCredits: number
    inviterRewardCredits: number
    maxUses: number | null
    startsAt: string | null
    expiresAt: string | null
  }>,
) {
  const [existing] = await db
    .select({ id: invitationCodes.id })
    .from(invitationCodes)
    .where(eq(invitationCodes.id, id))
    .limit(1)

  if (!existing) {
    throw new Error("邀请码不存在")
  }

  await db
    .update(invitationCodes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.inviteeRewardCredits !== undefined
        ? { inviteeRewardCredits: input.inviteeRewardCredits }
        : {}),
      ...(input.inviterRewardCredits !== undefined
        ? { inviterRewardCredits: input.inviterRewardCredits }
        : {}),
      ...(input.maxUses !== undefined ? { maxUses: input.maxUses } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(invitationCodes.id, id))
}

export async function listAdminInvitationRecords(filters?: {
  code?: string
  inviterEmail?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []
  const inviter = alias(users, "inviter_users")

  if (filters?.code?.trim()) {
    conditions.push(like(invitationRecords.inviteCode, `%${normalizeInviteCodeSearch(filters.code)}%`))
  }
  if (filters?.inviterEmail?.trim()) {
    const normalizedEmail = filters.inviterEmail.trim().toLowerCase()
    conditions.push(like(inviter.email, `%${normalizedEmail}%`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: invitationRecords.id,
        recordNo: invitationRecords.recordNo,
        inviteCode: invitationRecords.inviteCode,
        inviterUserId: invitationRecords.inviterUserId,
        inviteeUserId: invitationRecords.inviteeUserId,
        inviteeRewardCredits: invitationRecords.inviteeRewardCredits,
        inviterRewardCredits: invitationRecords.inviterRewardCredits,
        inviteeLedgerId: invitationRecords.inviteeLedgerId,
        inviterLedgerId: invitationRecords.inviterLedgerId,
        status: invitationRecords.status,
        clientIp: invitationRecords.clientIp,
        createdAt: invitationRecords.createdAt,
        inviterEmail: inviter.email,
      })
      .from(invitationRecords)
      .leftJoin(inviter, eq(inviter.id, invitationRecords.inviterUserId))
      .where(where)
      .orderBy(desc(invitationRecords.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(invitationRecords)
      .leftJoin(inviter, eq(inviter.id, invitationRecords.inviterUserId))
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

export async function listAdminInvitationRebateRecords(filters?: {
  inviterEmail?: string
  inviteeEmail?: string
  orderNo?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []
  const inviter = alias(users, "rebate_inviter_users")
  const invitee = alias(users, "rebate_invitee_users")

  if (filters?.inviterEmail?.trim()) {
    conditions.push(
      like(inviter.email, `%${filters.inviterEmail.trim().toLowerCase()}%`),
    )
  }
  if (filters?.inviteeEmail?.trim()) {
    conditions.push(
      like(invitee.email, `%${filters.inviteeEmail.trim().toLowerCase()}%`),
    )
  }
  if (filters?.orderNo?.trim()) {
    conditions.push(like(invitationRebateRecords.orderNo, `%${filters.orderNo.trim()}%`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: invitationRebateRecords.id,
        recordNo: invitationRebateRecords.recordNo,
        orderId: invitationRebateRecords.orderId,
        orderNo: invitationRebateRecords.orderNo,
        inviterUserId: invitationRebateRecords.inviterUserId,
        inviterEmail: inviter.email,
        inviteeUserId: invitationRebateRecords.inviteeUserId,
        inviteeEmail: invitee.email,
        baseAmountFen: invitationRebateRecords.baseAmountFen,
        rebateRateBps: invitationRebateRecords.rebateRateBps,
        rebateAmountFen: invitationRebateRecords.rebateAmountFen,
        creditUnitPriceFen: invitationRebateRecords.creditUnitPriceFen,
        rebateCredits: invitationRebateRecords.rebateCredits,
        ledgerId: invitationRebateRecords.ledgerId,
        status: invitationRebateRecords.status,
        createdAt: invitationRebateRecords.createdAt,
      })
      .from(invitationRebateRecords)
      .innerJoin(inviter, eq(inviter.id, invitationRebateRecords.inviterUserId))
      .innerJoin(invitee, eq(invitee.id, invitationRebateRecords.inviteeUserId))
      .where(where)
      .orderBy(desc(invitationRebateRecords.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(invitationRebateRecords)
      .innerJoin(inviter, eq(inviter.id, invitationRebateRecords.inviterUserId))
      .innerJoin(invitee, eq(invitee.id, invitationRebateRecords.inviteeUserId))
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
