import "server-only"

import crypto from "node:crypto"

import { and, count, desc, eq, gte } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { authAttempts } from "@/src/server/db/schema"
import { env } from "@/src/server/env"
import {
  nowIso,
  parseStoredDateTime,
  toBeijingSqlDateTime,
} from "@/src/server/utils/time"

export type AuthAttemptScope = "user_login" | "superadmin_login"

const AUTH_WINDOW_MINUTES = 10
const CAPTCHA_THRESHOLD = 3
const LOCK_THRESHOLD = 5
const LOCK_SECONDS = 10 * 60
const CAPTCHA_TTL_SECONDS = 10 * 60
const LOCK_REASON = "lock"

type AuthGuardInput = {
  scope: AuthAttemptScope
  identifier: string
  clientIp?: string | null
}

type CaptchaPayload = {
  scope: AuthAttemptScope
  identifier: string
  question: string
  answerHash: string
  nonce: string
  exp: number
}

export class AuthLockedError extends Error {
  retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super(`错误次数过多，请 ${Math.ceil(retryAfterSeconds / 60)} 分钟后再试`)
    this.name = "AuthLockedError"
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function normalizeIdentifier(identifier: string) {
  return identifier.trim().toLowerCase().slice(0, 191)
}

function minutesAgoSql(minutes: number) {
  return toBeijingSqlDateTime(new Date(Date.now() - minutes * 60 * 1000))
}

function sign(value: string) {
  return crypto
    .createHmac("sha256", env.SESSION_SECRET)
    .update(value)
    .digest("base64url")
}

function safeEqual(a: string, b: string) {
  const aBuffer = Buffer.from(a)
  const bBuffer = Buffer.from(b)
  if (aBuffer.length !== bBuffer.length) return false
  return crypto.timingSafeEqual(aBuffer, bBuffer)
}

function encodePayload(payload: CaptchaPayload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
}

function decodePayload(value: string) {
  return JSON.parse(
    Buffer.from(value, "base64url").toString("utf8"),
  ) as Partial<CaptchaPayload>
}

async function countFailures(input: AuthGuardInput) {
  const identifier = normalizeIdentifier(input.identifier)
  const boundary = minutesAgoSql(AUTH_WINDOW_MINUTES)
  const identifierWhere = and(
    eq(authAttempts.scope, input.scope),
    eq(authAttempts.identifier, identifier),
    gte(authAttempts.createdAt, boundary),
  )

  const [[identifierResult], [ipResult]] = await Promise.all([
    db.select({ total: count() }).from(authAttempts).where(identifierWhere),
    input.clientIp
      ? db
          .select({ total: count() })
          .from(authAttempts)
          .where(
            and(
              eq(authAttempts.scope, input.scope),
              eq(authAttempts.clientIp, input.clientIp),
              gte(authAttempts.createdAt, boundary),
            ),
          )
      : Promise.resolve([{ total: 0 }]),
  ])

  return Math.max(
    Number(identifierResult?.total ?? 0),
    Number(ipResult?.total ?? 0),
  )
}

function getLockRetryAfterSeconds(createdAt: string) {
  const lockedAt = parseStoredDateTime(createdAt).getTime()
  if (!Number.isFinite(lockedAt)) return LOCK_SECONDS

  return Math.max(
    0,
    Math.ceil((lockedAt + LOCK_SECONDS * 1000 - Date.now()) / 1000),
  )
}

async function getActiveLockRetryAfterSeconds(input: AuthGuardInput) {
  const identifier = normalizeIdentifier(input.identifier)
  const boundary = minutesAgoSql(LOCK_SECONDS / 60)
  const identifierLockQuery = db
    .select({ createdAt: authAttempts.createdAt })
    .from(authAttempts)
    .where(
      and(
        eq(authAttempts.scope, input.scope),
        eq(authAttempts.identifier, identifier),
        eq(authAttempts.reason, LOCK_REASON),
        gte(authAttempts.createdAt, boundary),
      ),
    )
    .orderBy(desc(authAttempts.createdAt))
    .limit(1)

  const [identifierRows, ipRows] = await Promise.all([
    identifierLockQuery,
    input.clientIp
      ? db
          .select({ createdAt: authAttempts.createdAt })
          .from(authAttempts)
          .where(
            and(
              eq(authAttempts.scope, input.scope),
              eq(authAttempts.clientIp, input.clientIp),
              eq(authAttempts.reason, LOCK_REASON),
              gte(authAttempts.createdAt, boundary),
            ),
          )
          .orderBy(desc(authAttempts.createdAt))
          .limit(1)
      : Promise.resolve([]),
  ])

  return [...identifierRows, ...ipRows].reduce(
    (maxRetryAfter, row) =>
      Math.max(maxRetryAfter, getLockRetryAfterSeconds(row.createdAt)),
    0,
  )
}

async function createLock(input: AuthGuardInput) {
  await db.insert(authAttempts).values({
    scope: input.scope,
    identifier: normalizeIdentifier(input.identifier),
    clientIp: input.clientIp ?? null,
    reason: LOCK_REASON,
    createdAt: nowIso(),
  })
}

export async function getAuthGuardState(input: AuthGuardInput) {
  await ensureDatabaseSchema()

  const [failedCount, retryAfterSeconds] = await Promise.all([
    countFailures(input),
    getActiveLockRetryAfterSeconds(input),
  ])

  return {
    failedCount,
    captchaRequired: failedCount >= CAPTCHA_THRESHOLD,
    locked: retryAfterSeconds > 0,
    retryAfterSeconds,
  }
}

export async function assertAuthAllowed(input: AuthGuardInput) {
  const state = await getAuthGuardState(input)
  if (state.locked) {
    throw new AuthLockedError(state.retryAfterSeconds)
  }

  return state
}

export async function recordAuthFailure(
  input: AuthGuardInput & {
    reason?: string
  },
) {
  await ensureDatabaseSchema()

  await db.insert(authAttempts).values({
    scope: input.scope,
    identifier: normalizeIdentifier(input.identifier),
    clientIp: input.clientIp ?? null,
    reason: input.reason?.slice(0, 50) ?? null,
    createdAt: nowIso(),
  })

  const state = await getAuthGuardState(input)
  if (!state.locked && state.failedCount >= LOCK_THRESHOLD) {
    await createLock(input)
    return getAuthGuardState(input)
  }

  return state
}

export async function clearAuthFailures(input: AuthGuardInput) {
  await ensureDatabaseSchema()

  await db
    .delete(authAttempts)
    .where(
      and(
        eq(authAttempts.scope, input.scope),
        eq(authAttempts.identifier, normalizeIdentifier(input.identifier)),
      ),
    )
}

function captchaAnswerHash(input: {
  scope: AuthAttemptScope
  identifier: string
  answer: string
  nonce: string
}) {
  return sign(
    [
      "captcha",
      input.scope,
      normalizeIdentifier(input.identifier),
      input.answer.trim(),
      input.nonce,
    ].join(":"),
  )
}

export function createAuthCaptcha(input: AuthGuardInput) {
  const left = crypto.randomInt(2, 10)
  const right = crypto.randomInt(2, 10)
  const answer = String(left + right)
  const nonce = crypto.randomBytes(16).toString("base64url")
  const payload: CaptchaPayload = {
    scope: input.scope,
    identifier: normalizeIdentifier(input.identifier),
    question: `${left} + ${right} = ?`,
    answerHash: captchaAnswerHash({
      scope: input.scope,
      identifier: input.identifier,
      answer,
      nonce,
    }),
    nonce,
    exp: Math.floor(Date.now() / 1000) + CAPTCHA_TTL_SECONDS,
  }

  const encodedPayload = encodePayload(payload)
  return {
    question: payload.question,
    token: `${encodedPayload}.${sign(encodedPayload)}`,
  }
}

export function verifyAuthCaptcha(input: AuthGuardInput & {
  token?: string | null
  answer?: string | null
}) {
  if (!input.token || !input.answer) return false

  const [encodedPayload, signature, extra] = input.token.split(".")
  if (!encodedPayload || !signature || extra) return false
  if (!safeEqual(signature, sign(encodedPayload))) return false

  try {
    const payload = decodePayload(encodedPayload)
    if (
      payload.scope !== input.scope ||
      payload.identifier !== normalizeIdentifier(input.identifier) ||
      typeof payload.question !== "string" ||
      typeof payload.answerHash !== "string" ||
      typeof payload.nonce !== "string" ||
      typeof payload.exp !== "number"
    ) {
      return false
    }

    if (payload.exp <= Math.floor(Date.now() / 1000)) return false

    const actualHash = captchaAnswerHash({
      scope: input.scope,
      identifier: input.identifier,
      answer: input.answer,
      nonce: payload.nonce,
    })

    return safeEqual(payload.answerHash, actualHash)
  } catch {
    return false
  }
}
