import "server-only"

import { and, count, desc, eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { creditLedger, users, wallets } from "@/src/server/db/schema"
import { createLedgerNo } from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso } from "@/src/server/utils/time"

type Executor = any

const LEDGER_REMARK_MAX_LENGTH = 255
const TRUNCATION_SUFFIX = "..."

function normalizeLedgerRemark(remark?: string | null) {
  const normalized = remark?.trim()
  if (!normalized) return null

  const chars = Array.from(normalized)
  if (chars.length <= LEDGER_REMARK_MAX_LENGTH) return normalized

  return `${chars
    .slice(0, LEDGER_REMARK_MAX_LENGTH - TRUNCATION_SUFFIX.length)
    .join("")}${TRUNCATION_SUFFIX}`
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
    relatedOrderId?: number | null
    relatedGenerationId?: number | null
    remark?: string | null
    operatorUserId?: number | null
  },
) {
  const wallet = await getLockedWalletByUserId(input.userId, executor)
  const balanceBefore = wallet.availableCredits
  const nextBalance =
    input.direction === "in"
      ? balanceBefore + input.credits
      : balanceBefore - input.credits

  if (nextBalance < 0) {
    throw new Error("余额不足")
  }

  const totalRechargedCredits =
    input.changeType === "recharge"
      ? wallet.totalRechargedCredits + input.credits
      : wallet.totalRechargedCredits

  const totalConsumedCredits =
    input.changeType === "generation_consume" ||
    input.changeType === "layer_demo_consume"
      ? wallet.totalConsumedCredits + input.credits
      : wallet.totalConsumedCredits

  await executor
    .update(wallets)
    .set({
      availableCredits: nextBalance,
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
  }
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
  const wallet = await getWalletByUserId(userId)
  return {
    availableCredits: wallet.availableCredits,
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
