import "server-only"

import crypto from "node:crypto"

import { and, count, desc, eq, gt, gte, isNull, sql } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { users, verificationCodes } from "@/src/server/db/schema"
import { env } from "@/src/server/env"
import { sendAliyunSmsCode } from "@/src/server/integrations/aliyun/sms"
import { normalizeChinaMobilePhone } from "@/src/server/utils/phone"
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

export type VerificationPurpose = "register" | "reset_password"

const TARGET_TYPE_SMS = "sms"
const SMS_PROVIDER = "aliyun_sms"
const SUPPRESSED_PROVIDER = "suppressed"

function dateTimeFromMs(value: number) {
  return toBeijingSqlDateTime(new Date(value))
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

function rateLimitError(retryAfterSeconds: number) {
  return new VerificationCodeRateLimitError(
    "验证码发送过于频繁，请稍后再试",
    retryAfterSeconds,
  )
}

async function countTargetSends(input: {
  phone: string
  purpose: VerificationPurpose
  boundary: string
}) {
  return countRecentSends(
    and(
      eq(verificationCodes.targetType, TARGET_TYPE_SMS),
      eq(verificationCodes.target, input.phone),
      eq(verificationCodes.purpose, input.purpose),
      gte(verificationCodes.createdAt, input.boundary),
    ),
  )
}

async function countIpSends(input: {
  clientIp: string
  purpose: VerificationPurpose
  boundary: string
}) {
  return countRecentSends(
    and(
      eq(verificationCodes.targetType, TARGET_TYPE_SMS),
      eq(verificationCodes.clientIp, input.clientIp),
      eq(verificationCodes.purpose, input.purpose),
      gte(verificationCodes.createdAt, input.boundary),
    ),
  )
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
  const hourBoundary = dateTimeFromMs(now - 60 * 60 * 1000)
  const dayBoundary = dateTimeFromMs(now - 24 * 60 * 60 * 1000)
  const [targetMinuteCount, targetHourCount, targetDayCount] =
    await Promise.all([
      countTargetSends({
        phone: input.phone,
        purpose: input.purpose,
        boundary: minuteBoundary,
      }),
      countTargetSends({
        phone: input.phone,
        purpose: input.purpose,
        boundary: hourBoundary,
      }),
      countTargetSends({
        phone: input.phone,
        purpose: input.purpose,
        boundary: dayBoundary,
      }),
    ])

  if (targetMinuteCount >= env.verificationCodeMaxSendsPerMinute) {
    throw rateLimitError(60)
  }
  if (targetHourCount >= env.verificationCodeMaxSendsPerHour) {
    throw rateLimitError(60 * 60)
  }
  if (targetDayCount >= env.verificationCodeMaxSendsPerDay) {
    throw rateLimitError(24 * 60 * 60)
  }

  if (!input.clientIp) return

  const [ipMinuteCount, ipHourCount, ipDayCount] = await Promise.all([
    countIpSends({
      clientIp: input.clientIp,
      purpose: input.purpose,
      boundary: minuteBoundary,
    }),
    countIpSends({
      clientIp: input.clientIp,
      purpose: input.purpose,
      boundary: hourBoundary,
    }),
    countIpSends({
      clientIp: input.clientIp,
      purpose: input.purpose,
      boundary: dayBoundary,
    }),
  ])

  if (ipMinuteCount >= env.verificationCodeMaxSendsPerMinute) {
    throw rateLimitError(60)
  }
  if (ipHourCount >= env.verificationCodeMaxIpSendsPerHour) {
    throw rateLimitError(60 * 60)
  }
  if (ipDayCount >= env.verificationCodeMaxIpSendsPerDay) {
    throw rateLimitError(24 * 60 * 60)
  }
}

async function insertSmsCodeRecord(input: {
  purpose: VerificationPurpose
  phone: string
  code: string
  status: "sent" | "suppressed"
  clientIp?: string | null
  userAgent?: string | null
  sendProvider: typeof SMS_PROVIDER | typeof SUPPRESSED_PROVIDER
  providerRequestId?: string | null
  providerBizId?: string | null
  errorMessage?: string | null
}) {
  const now = nowIso()
  const expiresAt = dateTimeFromMs(
    Date.now() + env.verificationCodeTtlMinutes * 60 * 1000,
  )

  await db.insert(verificationCodes).values({
    purpose: input.purpose,
    targetType: TARGET_TYPE_SMS,
    target: input.phone,
    codeHash: hashVerificationCode({
      target: input.phone,
      purpose: input.purpose,
      code: input.code,
    }),
    status: input.status,
    attempts: 0,
    maxAttempts: env.verificationCodeMaxVerifyAttempts,
    clientIp: input.clientIp ?? null,
    userAgent: input.userAgent ?? null,
    sendProvider: input.sendProvider,
    providerRequestId: input.providerRequestId ?? null,
    providerBizId: input.providerBizId ?? null,
    errorMessage: input.errorMessage?.slice(0, 500) ?? null,
    expiresAt,
    verifiedAt: null,
    consumedAt: null,
    createdAt: now,
    updatedAt: now,
  })
}

function buildSendResponse(phone: string) {
  return {
    phone,
    cooldownSeconds: env.verificationCodeCooldownSeconds,
    expiresInSeconds: env.verificationCodeTtlMinutes * 60,
  }
}

async function sendSmsCode(input: {
  purpose: VerificationPurpose
  phone: string
  clientIp?: string | null
  userAgent?: string | null
}) {
  const code = createSmsCode()
  const sendResult = await sendAliyunSmsCode({
    phone: input.phone,
    code,
  })

  await insertSmsCodeRecord({
    purpose: input.purpose,
    phone: input.phone,
    code,
    status: "sent",
    clientIp: input.clientIp,
    userAgent: input.userAgent,
    sendProvider: SMS_PROVIDER,
    providerRequestId: sendResult.requestId,
    providerBizId: sendResult.bizId,
    errorMessage: null,
  })

  return buildSendResponse(input.phone)
}

async function recordSuppressedSmsCode(input: {
  purpose: VerificationPurpose
  phone: string
  clientIp?: string | null
  userAgent?: string | null
  reason: string
}) {
  await insertSmsCodeRecord({
    purpose: input.purpose,
    phone: input.phone,
    code: createSmsCode(),
    status: "suppressed",
    clientIp: input.clientIp,
    userAgent: input.userAgent,
    sendProvider: SUPPRESSED_PROVIDER,
    errorMessage: input.reason,
  })

  return buildSendResponse(input.phone)
}

export async function sendRegisterSmsCode(input: {
  phone: string
  clientIp?: string | null
  userAgent?: string | null
}) {
  await ensureDatabaseSchema()

  const phone = normalizeChinaMobilePhone(input.phone)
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

  return sendSmsCode({
    phone,
    purpose,
    clientIp: input.clientIp,
    userAgent: input.userAgent,
  })
}

export async function sendResetPasswordSmsCode(input: {
  phone: string
  clientIp?: string | null
  userAgent?: string | null
}) {
  await ensureDatabaseSchema()

  const phone = normalizeChinaMobilePhone(input.phone)
  const purpose: VerificationPurpose = "reset_password"

  await assertCanSend({
    phone,
    purpose,
    clientIp: input.clientIp,
  })

  const [existingUser] = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1)

  if (!existingUser || existingUser.status !== "active") {
    return recordSuppressedSmsCode({
      phone,
      purpose,
      clientIp: input.clientIp,
      userAgent: input.userAgent,
      reason: "reset_password target unavailable",
    })
  }

  return sendSmsCode({
    phone,
    purpose,
    clientIp: input.clientIp,
    userAgent: input.userAgent,
  })
}

async function verifySmsCode(input: {
  phone: string
  code: string
  purpose: VerificationPurpose
}) {
  await ensureDatabaseSchema()

  const phone = normalizeChinaMobilePhone(input.phone)
  const code = normalizeCode(input.code)
  const now = nowIso()

  const [record] = await db
    .select()
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.targetType, TARGET_TYPE_SMS),
        eq(verificationCodes.target, phone),
        eq(verificationCodes.purpose, input.purpose),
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
    purpose: input.purpose,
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

export async function verifyRegisterSmsCode(input: {
  phone: string
  code: string
}) {
  return verifySmsCode({
    phone: input.phone,
    code: input.code,
    purpose: "register",
  })
}

export async function verifyResetPasswordSmsCode(input: {
  phone: string
  code: string
}) {
  return verifySmsCode({
    phone: input.phone,
    code: input.code,
    purpose: "reset_password",
  })
}
