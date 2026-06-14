import "server-only"

import { and, count, desc, eq, inArray } from "drizzle-orm"

import { DAILY_LOGIN_GIFT_CREDITS } from "@/src/server/config/business"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import { db } from "@/src/server/db"
import { creditLedger, users, wallets } from "@/src/server/db/schema"
import { createLedgerNo } from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso } from "@/src/server/utils/time"

type Executor = any
type WalletBucketPolicy = "auto" | "permanent" | "daily_gift"

const CONSUME_CHANGE_TYPES = ["generation_consume", "layer_demo_consume"]

const LEDGER_REMARK_MAX_LENGTH = 255
const TRUNCATION_SUFFIX = "..."
const LOCAL_SINGLE_USER_CREDITS = 999_999

export function isLocalUnlimitedCreditMode() {
  return isOpenSourceSingleUserMode() && isLocalAppConfigured()
}

function normalizeLedgerRemark(remark?: string | null) {
  const normalized = remark?.trim()
  if (!normalized) return null

  const chars = Array.from(normalized)
  if (chars.length <= LEDGER_REMARK_MAX_LENGTH) return normalized

  return `${chars
    .slice(0, LEDGER_REMARK_MAX_LENGTH - TRUNCATION_SUFFIX.length)
    .join("")}${TRUNCATION_SUFFIX}`
}

function normalizeBucketCredits(value: number | null | undefined) {
  return Math.max(0, Number(value ?? 0))
}

function getSafeDailyGiftCredits(wallet: typeof wallets.$inferSelect) {
  return Math.min(
    Math.max(0, wallet.dailyGiftCredits ?? 0),
    Math.max(0, wallet.availableCredits),
  )
}

function getSafePermanentCredits(wallet: typeof wallets.$inferSelect) {
  return Math.max(0, wallet.availableCredits - getSafeDailyGiftCredits(wallet))
}

function resolveBucketSplit(
  wallet: typeof wallets.$inferSelect,
  input: {
    direction: "in" | "out"
    credits: number
    bucketPolicy?: WalletBucketPolicy
    dailyGiftCredits?: number
    permanentCredits?: number
  },
) {
  const hasExplicitSplit =
    input.dailyGiftCredits !== undefined || input.permanentCredits !== undefined

  if (hasExplicitSplit) {
    const dailyGiftCredits = normalizeBucketCredits(input.dailyGiftCredits)
    const permanentCredits =
      input.permanentCredits === undefined
        ? input.credits - dailyGiftCredits
        : normalizeBucketCredits(input.permanentCredits)

    if (dailyGiftCredits < 0 || permanentCredits < 0) {
      throw new Error("钱包流水积分拆分不合法")
    }

    if (dailyGiftCredits + permanentCredits !== input.credits) {
      throw new Error("钱包流水积分拆分不合法")
    }

    return {
      dailyGiftCredits,
      permanentCredits,
    }
  }

  const policy =
    input.bucketPolicy ?? (input.direction === "out" ? "auto" : "permanent")

  if (input.direction === "in") {
    return policy === "daily_gift"
      ? { dailyGiftCredits: input.credits, permanentCredits: 0 }
      : { dailyGiftCredits: 0, permanentCredits: input.credits }
  }

  if (policy === "daily_gift") {
    return { dailyGiftCredits: input.credits, permanentCredits: 0 }
  }

  if (policy === "permanent") {
    return { dailyGiftCredits: 0, permanentCredits: input.credits }
  }

  const dailyGiftCredits = Math.min(getSafeDailyGiftCredits(wallet), input.credits)
  return {
    dailyGiftCredits,
    permanentCredits: input.credits - dailyGiftCredits,
  }
}

export async function ensureWallet(userId: number, executor: Executor = db) {
  const [wallet] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1)

  if (wallet) return wallet

  const now = nowIso()
  await executor.insert(wallets).values({
    userId,
    availableCredits: 0,
    dailyGiftCredits: 0,
    dailyGiftDate: null,
    totalRechargedCredits: 0,
    totalConsumedCredits: 0,
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1)

  if (!created) {
    throw new Error("钱包初始化失败")
  }

  return created
}

export async function getWalletByUserId(userId: number) {
  if (isLocalUnlimitedCreditMode()) {
    const now = nowIso()
    return {
      id: 0,
      userId,
      availableCredits: LOCAL_SINGLE_USER_CREDITS,
      dailyGiftCredits: 0,
      dailyGiftDate: null,
      totalRechargedCredits: LOCAL_SINGLE_USER_CREDITS,
      totalConsumedCredits: 0,
      createdAt: now,
      updatedAt: now,
    }
  }

  return ensureWallet(userId)
}

async function getLockedWalletByUserId(userId: number, executor: Executor) {
  await ensureWallet(userId, executor)

  const [wallet] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1)
    .for("update")

  if (!wallet) {
    throw new Error("钱包初始化失败")
  }

  return wallet
}

export async function applyWalletChange(
  executor: Executor,
  input: {
    userId: number
    changeType: string
    direction: "in" | "out"
    credits: number
    bucketPolicy?: WalletBucketPolicy
    dailyGiftCredits?: number
    permanentCredits?: number
    dailyGiftDate?: string | null
    setDailyGiftDate?: string | null
    relatedOrderId?: number | null
    relatedGenerationId?: number | null
    remark?: string | null
    operatorUserId?: number | null
  },
) {
  if (isLocalUnlimitedCreditMode()) {
    return {
      ledgerId: 0,
      ledgerNo: "LOCAL",
      balanceBefore: LOCAL_SINGLE_USER_CREDITS,
      balanceAfter: LOCAL_SINGLE_USER_CREDITS,
      dailyGiftCredits: 0,
      permanentCredits: input.credits,
    }
  }

  const wallet = await getLockedWalletByUserId(input.userId, executor)
  const balanceBefore = wallet.availableCredits
  const currentDailyGiftCredits = getSafeDailyGiftCredits(wallet)
  const currentPermanentCredits = getSafePermanentCredits(wallet)
  const split = resolveBucketSplit(wallet, input)

  const nextBalance =
    input.direction === "in"
      ? balanceBefore + input.credits
      : balanceBefore - input.credits

  if (nextBalance < 0) {
    throw new Error("余额不足")
  }

  const nextDailyGiftCredits =
    input.direction === "in"
      ? currentDailyGiftCredits + split.dailyGiftCredits
      : currentDailyGiftCredits - split.dailyGiftCredits

  if (nextDailyGiftCredits < 0) {
    throw new Error("每日赠送 AI 点余额不足")
  }

  if (input.direction === "out" && split.permanentCredits > currentPermanentCredits) {
    throw new Error("余额不足")
  }

  const normalizedNextDailyGiftCredits = Math.min(
    Math.max(0, nextDailyGiftCredits),
    Math.max(0, nextBalance),
  )

  const totalRechargedCredits =
    input.direction === "in" && input.changeType === "recharge"
      ? wallet.totalRechargedCredits + input.credits
      : wallet.totalRechargedCredits

  const totalConsumedCredits =
    input.direction === "out" &&
    (input.changeType === "generation_consume" ||
      input.changeType === "layer_demo_consume")
      ? wallet.totalConsumedCredits + input.credits
      : wallet.totalConsumedCredits

  const nextDailyGiftDate =
    input.setDailyGiftDate !== undefined
      ? input.setDailyGiftDate
      : wallet.dailyGiftDate

  await executor
    .update(wallets)
    .set({
      availableCredits: nextBalance,
      dailyGiftCredits: normalizedNextDailyGiftCredits,
      dailyGiftDate: nextDailyGiftDate,
      totalRechargedCredits,
      totalConsumedCredits,
      updatedAt: nowIso(),
    })
    .where(eq(wallets.userId, input.userId))

  const ledgerNo = createLedgerNo()
  await executor.insert(creditLedger).values({
    ledgerNo,
    userId: input.userId,
    changeType: input.changeType,
    direction: input.direction,
    credits: input.credits,
    dailyGiftCredits: split.dailyGiftCredits,
    permanentCredits: split.permanentCredits,
    dailyGiftDate:
      split.dailyGiftCredits > 0
        ? input.dailyGiftDate ?? wallet.dailyGiftDate ?? null
        : null,
    balanceBefore,
    balanceAfter: nextBalance,
    relatedOrderId: input.relatedOrderId ?? null,
    relatedGenerationId: input.relatedGenerationId ?? null,
    remark: normalizeLedgerRemark(input.remark),
    operatorUserId: input.operatorUserId ?? null,
    createdAt: nowIso(),
  })

  const [ledger] = await executor
    .select({
      id: creditLedger.id,
      ledgerNo: creditLedger.ledgerNo,
    })
    .from(creditLedger)
    .where(eq(creditLedger.ledgerNo, ledgerNo))
    .limit(1)

  if (!ledger) {
    throw new Error("账本记录创建失败")
  }

  return {
    ledgerId: ledger.id,
    ledgerNo: ledger.ledgerNo,
    balanceBefore,
    balanceAfter: nextBalance,
    dailyGiftCredits: split.dailyGiftCredits,
    permanentCredits: split.permanentCredits,
  }
}

async function findOriginalConsumeLedger(
  executor: Executor,
  input: {
    userId: number
    originalLedgerNo?: string | null
    relatedGenerationId?: number | null
    relatedOrderId?: number | null
  },
) {
  if (input.originalLedgerNo) {
    const [ledger] = await executor
      .select()
      .from(creditLedger)
      .where(
        and(
          eq(creditLedger.userId, input.userId),
          eq(creditLedger.ledgerNo, input.originalLedgerNo),
          eq(creditLedger.direction, "out"),
        ),
      )
      .limit(1)
    return ledger ?? null
  }

  const conditions = [
    eq(creditLedger.userId, input.userId),
    eq(creditLedger.direction, "out"),
    inArray(creditLedger.changeType, CONSUME_CHANGE_TYPES),
  ]
  if (input.relatedGenerationId) {
    conditions.push(eq(creditLedger.relatedGenerationId, input.relatedGenerationId))
  }
  if (input.relatedOrderId) {
    conditions.push(eq(creditLedger.relatedOrderId, input.relatedOrderId))
  }

  const [ledger] = await executor
    .select()
    .from(creditLedger)
    .where(and(...conditions))
    .orderBy(desc(creditLedger.createdAt))
    .limit(1)

  return ledger ?? null
}

export async function applyWalletRefundFromOriginalConsume(
  executor: Executor,
  input: {
    userId: number
    changeType: string
    credits: number
    originalLedgerNo?: string | null
    relatedOrderId?: number | null
    relatedGenerationId?: number | null
    remark?: string | null
    operatorUserId?: number | null
  },
) {
  const original = await findOriginalConsumeLedger(executor, input)

  if (!original) {
    return applyWalletChange(executor, {
      userId: input.userId,
      changeType: input.changeType,
      direction: "in",
      credits: input.credits,
      bucketPolicy: "permanent",
      relatedOrderId: input.relatedOrderId,
      relatedGenerationId: input.relatedGenerationId,
      remark: input.remark,
      operatorUserId: input.operatorUserId,
    })
  }

  const originalDaily = normalizeBucketCredits(original.dailyGiftCredits)
  const originalPermanent = normalizeBucketCredits(original.permanentCredits)
  const hasBucketSplit = originalDaily + originalPermanent > 0

  let dailyCandidate = hasBucketSplit
    ? Math.min(input.credits, originalDaily)
    : 0
  let permanentCredits = hasBucketSplit
    ? Math.min(input.credits - dailyCandidate, originalPermanent)
    : input.credits

  const assignedCredits = dailyCandidate + permanentCredits
  if (assignedCredits < input.credits) {
    permanentCredits += input.credits - assignedCredits
  }

  const wallet = await getLockedWalletByUserId(input.userId, executor)
  const currentDailyGiftCredits = getSafeDailyGiftCredits(wallet)
  const sameDailyGiftDate =
    Boolean(original.dailyGiftDate) && original.dailyGiftDate === wallet.dailyGiftDate
  const restorableDailyCredits = sameDailyGiftDate
    ? Math.min(
        dailyCandidate,
        Math.max(0, DAILY_LOGIN_GIFT_CREDITS - currentDailyGiftCredits),
      )
    : 0

  const refundableCredits = permanentCredits + restorableDailyCredits
  if (refundableCredits <= 0) {
    return null
  }

  return applyWalletChange(executor, {
    userId: input.userId,
    changeType: input.changeType,
    direction: "in",
    credits: refundableCredits,
    dailyGiftCredits: restorableDailyCredits,
    permanentCredits,
    dailyGiftDate: original.dailyGiftDate,
    relatedOrderId: input.relatedOrderId,
    relatedGenerationId: input.relatedGenerationId,
    remark: input.remark,
    operatorUserId: input.operatorUserId,
  })
}

export async function listWalletLedgerByUserId(userId: number, page = 1, pageSize = 20) {
  const pagination = normalizePagination({ page, pageSize })
  const where = eq(creditLedger.userId, userId)
  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(creditLedger)
      .where(where)
      .orderBy(desc(creditLedger.createdAt))
      .limit(pagination.pageSize)
      .offset(pagination.offset),
    db.select({ total: count() }).from(creditLedger).where(where),
  ])

  return {
    items,
    pagination: buildPaginationMeta({
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function getWalletSummary(userId: number) {
  if (isLocalUnlimitedCreditMode()) {
    return {
      availableCredits: LOCAL_SINGLE_USER_CREDITS,
      dailyGiftCredits: 0,
      longTermCredits: LOCAL_SINGLE_USER_CREDITS,
      dailyGiftDate: null,
      totalRechargedCredits: LOCAL_SINGLE_USER_CREDITS,
      totalConsumedCredits: 0,
    }
  }

  const wallet = await getWalletByUserId(userId)
  const dailyGiftCredits = getSafeDailyGiftCredits(wallet)
  return {
    availableCredits: wallet.availableCredits,
    dailyGiftCredits,
    longTermCredits: Math.max(0, wallet.availableCredits - dailyGiftCredits),
    dailyGiftDate: wallet.dailyGiftDate,
    totalRechargedCredits: wallet.totalRechargedCredits,
    totalConsumedCredits: wallet.totalConsumedCredits,
  }
}

export async function listAdminWalletLedger(filters?: {
  userEmail?: string
  changeType?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })

  const conditions = []
  if (filters?.changeType) {
    conditions.push(eq(creditLedger.changeType, filters.changeType))
  }
  if (filters?.userEmail) {
    conditions.push(eq(users.email, filters.userEmail.trim().toLowerCase()))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: creditLedger.id,
        ledgerNo: creditLedger.ledgerNo,
        userId: creditLedger.userId,
        email: users.email,
        changeType: creditLedger.changeType,
        direction: creditLedger.direction,
        credits: creditLedger.credits,
        dailyGiftCredits: creditLedger.dailyGiftCredits,
        permanentCredits: creditLedger.permanentCredits,
        dailyGiftDate: creditLedger.dailyGiftDate,
        balanceBefore: creditLedger.balanceBefore,
        balanceAfter: creditLedger.balanceAfter,
        remark: creditLedger.remark,
        relatedOrderId: creditLedger.relatedOrderId,
        relatedGenerationId: creditLedger.relatedGenerationId,
        operatorUserId: creditLedger.operatorUserId,
        createdAt: creditLedger.createdAt,
      })
      .from(creditLedger)
      .innerJoin(users, eq(users.id, creditLedger.userId))
      .where(where)
      .orderBy(desc(creditLedger.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(creditLedger)
      .innerJoin(users, eq(users.id, creditLedger.userId))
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
