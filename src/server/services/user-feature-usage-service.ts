import "server-only"

import { and, eq } from "drizzle-orm"

import { db, pool } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { userFeatureUsages, users } from "@/src/server/db/schema"
import { normalizeVipState } from "@/src/server/services/membership-service"
import { nowIso } from "@/src/server/utils/time"

export const QR_DOWNLOAD_FEATURE_KEY = "qr_download" as const
export const QR_DOWNLOAD_LIMIT_EXCEEDED_CODE = "QR_DOWNLOAD_LIMIT_EXCEEDED"
export const QR_DOWNLOAD_LIMIT_MESSAGE =
  "免费用户仅可使用 1 次，升级后可无限使用"

const QR_DOWNLOAD_FREE_LIMIT = 1

export type UserFeatureKey = typeof QR_DOWNLOAD_FEATURE_KEY

type FeatureUsageUser = Pick<
  typeof users.$inferSelect,
  "id" | "vipTier" | "vipExpireAt"
>

export type QrDownloadEntitlement = {
  allowed: boolean
  usedCount: number
  limit: number | null
  remaining: number | null
  unlimited: boolean
  reason?: typeof QR_DOWNLOAD_LIMIT_EXCEEDED_CODE
  message?: string
}

export class QrDownloadLimitExceededError extends Error {
  readonly status = 403
  readonly code = QR_DOWNLOAD_LIMIT_EXCEEDED_CODE
  readonly entitlement: QrDownloadEntitlement

  constructor(entitlement: QrDownloadEntitlement) {
    super(QR_DOWNLOAD_LIMIT_MESSAGE)
    this.name = "QrDownloadLimitExceededError"
    this.entitlement = entitlement
  }
}

export function isQrDownloadLimitExceededError(
  error: unknown,
): error is QrDownloadLimitExceededError {
  return (
    error instanceof QrDownloadLimitExceededError ||
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === QR_DOWNLOAD_LIMIT_EXCEEDED_CODE)
  )
}

function isQrDownloadUnlimited(user: FeatureUsageUser) {
  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })

  return Boolean(
    membership.isVipActive &&
      (membership.vipTier === "vip" || membership.vipTier === "super"),
  )
}

async function getFeatureUsageCount(userId: number, featureKey: UserFeatureKey) {
  await ensureDatabaseSchema()

  const [usage] = await db
    .select({
      usedCount: userFeatureUsages.usedCount,
    })
    .from(userFeatureUsages)
    .where(
      and(
        eq(userFeatureUsages.userId, userId),
        eq(userFeatureUsages.featureKey, featureKey),
      ),
    )
    .limit(1)

  return Number(usage?.usedCount ?? 0)
}

export async function getQrDownloadEntitlement(
  user: FeatureUsageUser,
): Promise<QrDownloadEntitlement> {
  const unlimited = isQrDownloadUnlimited(user)
  const usedCount = await getFeatureUsageCount(user.id, QR_DOWNLOAD_FEATURE_KEY)

  if (unlimited) {
    return {
      allowed: true,
      usedCount,
      limit: null,
      remaining: null,
      unlimited: true,
    }
  }

  const remaining = Math.max(QR_DOWNLOAD_FREE_LIMIT - usedCount, 0)
  const allowed = remaining > 0

  return {
    allowed,
    usedCount,
    limit: QR_DOWNLOAD_FREE_LIMIT,
    remaining,
    unlimited: false,
    reason: allowed ? undefined : QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
    message: allowed ? undefined : QR_DOWNLOAD_LIMIT_MESSAGE,
  }
}

export async function assertQrDownloadAllowed(user: FeatureUsageUser) {
  const entitlement = await getQrDownloadEntitlement(user)
  if (!entitlement.allowed) {
    throw new QrDownloadLimitExceededError(entitlement)
  }
  return entitlement
}

function readAffectedRows(result: unknown) {
  if (!result || typeof result !== "object" || !("affectedRows" in result)) {
    return 0
  }

  const affectedRows = (result as { affectedRows?: unknown }).affectedRows
  return typeof affectedRows === "number" ? affectedRows : 0
}

function readUsedCount(rows: unknown) {
  if (!Array.isArray(rows)) return 0

  const [row] = rows as Array<{ used_count?: unknown }>
  const value = row?.used_count
  if (typeof value === "number") return value
  if (typeof value === "string") return Number(value) || 0
  return 0
}

export async function consumeQrDownloadUsage(user: FeatureUsageUser) {
  if (isQrDownloadUnlimited(user)) {
    return getQrDownloadEntitlement(user)
  }

  await ensureDatabaseSchema()

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const now = nowIso()

    await connection.execute(
      `
        INSERT INTO user_feature_usages
          (user_id, feature_key, used_count, created_at, updated_at, last_used_at)
        VALUES
          (?, ?, 0, ?, ?, NULL)
        ON DUPLICATE KEY UPDATE updated_at = updated_at
      `,
      [user.id, QR_DOWNLOAD_FEATURE_KEY, now, now],
    )

    const [rows] = await connection.execute(
      `
        SELECT used_count
        FROM user_feature_usages
        WHERE user_id = ? AND feature_key = ?
        FOR UPDATE
      `,
      [user.id, QR_DOWNLOAD_FEATURE_KEY],
    )
    const usedCount = readUsedCount(rows)

    if (usedCount >= QR_DOWNLOAD_FREE_LIMIT) {
      const entitlement: QrDownloadEntitlement = {
        allowed: false,
        usedCount,
        limit: QR_DOWNLOAD_FREE_LIMIT,
        remaining: 0,
        unlimited: false,
        reason: QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
        message: QR_DOWNLOAD_LIMIT_MESSAGE,
      }
      throw new QrDownloadLimitExceededError(entitlement)
    }

    const [updateResult] = await connection.execute(
      `
        UPDATE user_feature_usages
        SET used_count = used_count + 1,
            updated_at = ?,
            last_used_at = ?
        WHERE user_id = ?
          AND feature_key = ?
          AND used_count < ?
      `,
      [
        now,
        now,
        user.id,
        QR_DOWNLOAD_FEATURE_KEY,
        QR_DOWNLOAD_FREE_LIMIT,
      ],
    )

    if (readAffectedRows(updateResult) !== 1) {
      const entitlement: QrDownloadEntitlement = {
        allowed: false,
        usedCount,
        limit: QR_DOWNLOAD_FREE_LIMIT,
        remaining: 0,
        unlimited: false,
        reason: QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
        message: QR_DOWNLOAD_LIMIT_MESSAGE,
      }
      throw new QrDownloadLimitExceededError(entitlement)
    }

    await connection.commit()

    return {
      allowed: true,
      usedCount: usedCount + 1,
      limit: QR_DOWNLOAD_FREE_LIMIT,
      remaining: Math.max(QR_DOWNLOAD_FREE_LIMIT - usedCount - 1, 0),
      unlimited: false,
    } satisfies QrDownloadEntitlement
  } catch (error) {
    await connection.rollback().catch(() => undefined)
    throw error
  } finally {
    connection.release()
  }
}
