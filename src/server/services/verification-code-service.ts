import "server-only"

import crypto from "node:crypto"

import { and, count, desc, eq, gt, gte, isNull, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { users, verificationCodes } from "@/src/server/db/schema"
import { env } from "@/src/server/env"
import { sendAliyunSmsCode } from "@/src/server/integrations/aliyun/sms"
import {
  nowIso,
  parseStoredDateTime,
  toBeijingSqlDateTime,
} from "@/src/server/utils/time"

export class VerificationCodeRateLimitError extends Error {
  retryAfterSeconds: number

  constructor(message: string, retryAfterSeconds: number) {
    super(message)
    this.name = "VerificationCodeRateLimitError"
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export type VerificationPurpose = "register"

const TARGET_TYPE_SMS = "sms"

function dateTimeFromMs(value: number) {
  return toBeijingSqlDateTime(new Date(value))
}

function normalizePhone(phone: string) {
  const compact = phone.trim().replace(/[\s-]/g, "")
  const withoutCountryCode = compact.startsWith("+86")
    ? compact.slice(3)
    : compact.startsWith("0086")
      ? compact.slice(4)
      : compact.startsWith("86") && compact.length === 13
        ? compact.slice(2)
        : compact

  if (!/^1[3-9]\d{9}$/.test(withoutCountryCode)) {
    throw new Error("请输入有效的中国大陆手机号")
  }

  return withoutCountryCode
}

function normalizeCode(code: string) {
  const normalized = code.trim()
  if (!/^\d{6}$/.test(normalized)) {
    throw new Error("请输入6位短信验证码")
  }
  return normalized
}

function createSmsCode() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0")
}

function hashVerificationCode(input: {
  target: string
  purpose: VerificationPurpose
  code: string
}) {
  return crypto
    .createHash("sha256")
    .update(`${env.SESSION_SECRET}:${input.purpose}:${input.target}:${input.code}`)
    .digest("hex")
}

async function countRecentSends(where: ReturnType<typeof and>) {
  const [result] = await db
    .select({ total: count() })
    .from(verificationCodes)
    .where(where)
  return result?.total ?? 0
}

async function assertCanSend(input: {
  phone: string
  purpose: VerificationPurpose
  clientIp?: string | null
}) {
  const now = Date.now()
  const cooldownBoundary = dateTimeFromMs(
    now - env.verificationCodeCooldownSeconds * 1000,
  )

  const [recent] = await db
    .select({
      createdAt: verificationCodes.createdAt,
    })
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.targetType, TARGET_TYPE_SMS),
        eq(verificationCodes.target, input.phone),
        eq(verificationCodes.purpose, input.purpose),
        gte(verificationCodes.createdAt, cooldownBoundary),
      ),
    )
    .orderBy(desc(verificationCodes.createdAt))
    .limit(1)

  if (recent) {
    const recentCreatedAt = parseStoredDateTime(recent.createdAt).getTime()
    const retryAfterSeconds = Number.isFinite(recentCreatedAt)
      ? Math.max(
          1,
          Math.ceil(
            (recentCreatedAt +
              env.verificationCodeCooldownSeconds * 1000 -
              now) /
              1000,
          ),
        )
      : env.verificationCodeCooldownSeconds

    throw new VerificationCodeRateLimitError(
      `请等待 ${retryAfterSeconds} 秒后再获取验证码`,
      retryAfterSeconds,
    )
  }

  const minuteBoundary = dateTimeFromMs(now - 60 * 1000)
  const targetSendCount = await countRecentSends(
    and(
      eq(verificationCodes.targetType, TARGET_TYPE_SMS),
      eq(verificationCodes.target, input.phone),
      eq(verificationCodes.purpose, input.purpose),
      gte(verificationCodes.createdAt, minuteBoundary),
    ),
  )

  if (targetSendCount >= env.verificationCodeMaxSendsPerMinute) {
    throw new VerificationCodeRateLimitError(
      "验证码发送过于频繁，请稍后再试",
      60,
    )
  }

  if (!input.clientIp) return

  const ipSendCount = await countRecentSends(
    and(
      eq(verificationCodes.clientIp, input.clientIp),
      eq(verificationCodes.purpose, input.purpose),
      gte(verificationCodes.createdAt, minuteBoundary),
    ),
  )

  if (ipSendCount >= env.verificationCodeMaxSendsPerMinute) {
    throw new VerificationCodeRateLimitError(
      "验证码发送过于频繁，请稍后再试",
      60,
    )
  }
}

export async function sendRegisterSmsCode(input: {
  phone: string
  clientIp?: string | null
  userAgent?: string | null
}) {
  await ensureDatabaseSchema()

  const phone = normalizePhone(input.phone)
  const purpose: VerificationPurpose = "register"

  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1)

  if (existingUser) {
    throw new Error("手机号已注册，请直接登录")
  }

  await assertCanSend({
    phone,
    purpose,
    clientIp: input.clientIp,
  })

  const code = createSmsCode()
  const now = nowIso()
  const expiresAt = dateTimeFromMs(
    Date.now() + env.verificationCodeTtlMinutes * 60 * 1000,
  )
  const sendResult = await sendAliyunSmsCode({
    phone,
    code,
  })

  await db.insert(verificationCodes).values({
    purpose,
    targetType: TARGET_TYPE_SMS,
    target: phone,
    codeHash: hashVerificationCode({
      target: phone,
      purpose,
      code,
    }),
    status: "sent",
    attempts: 0,
    maxAttempts: env.verificationCodeMaxVerifyAttempts,
    clientIp: input.clientIp ?? null,
    userAgent: input.userAgent ?? null,
    sendProvider: "aliyun_sms",
    providerRequestId: sendResult.requestId,
    providerBizId: sendResult.bizId,
    errorMessage: null,
    expiresAt,
    verifiedAt: null,
    consumedAt: null,
    createdAt: now,
    updatedAt: now,
  })

  return {
    phone,
    cooldownSeconds: env.verificationCodeCooldownSeconds,
    expiresInSeconds: env.verificationCodeTtlMinutes * 60,
  }
}

export async function verifyRegisterSmsCode(input: {
  phone: string
  code: string
}) {
  await ensureDatabaseSchema()

  const phone = normalizePhone(input.phone)
  const purpose: VerificationPurpose = "register"
  const code = normalizeCode(input.code)
  const now = nowIso()

  const [record] = await db
    .select()
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.targetType, TARGET_TYPE_SMS),
        eq(verificationCodes.target, phone),
        eq(verificationCodes.purpose, purpose),
        eq(verificationCodes.status, "sent"),
        gt(verificationCodes.expiresAt, now),
        isNull(verificationCodes.consumedAt),
      ),
    )
    .orderBy(desc(verificationCodes.createdAt))
    .limit(1)

  if (!record) {
    throw new Error("验证码不正确或已过期")
  }

  if (record.attempts >= record.maxAttempts) {
    throw new Error("验证码尝试次数过多，请重新获取")
  }

  const codeHash = hashVerificationCode({
    target: phone,
    purpose,
    code,
  })

  if (codeHash !== record.codeHash) {
    await db
      .update(verificationCodes)
      .set({
        attempts: sql`${verificationCodes.attempts} + 1`,
        updatedAt: now,
      })
      .where(eq(verificationCodes.id, record.id))

    throw new Error("验证码不正确或已过期")
  }

  await db
    .update(verificationCodes)
    .set({
      status: "used",
      attempts: sql`${verificationCodes.attempts} + 1`,
      verifiedAt: now,
      consumedAt: now,
      updatedAt: now,
    })
    .where(eq(verificationCodes.id, record.id))

  return {
    phone,
  }
}
