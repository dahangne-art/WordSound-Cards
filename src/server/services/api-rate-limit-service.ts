import "server-only"

import { and, count, eq, gte } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { apiRateEvents } from "@/src/server/db/schema"
import { nowIso, toBeijingSqlDateTime } from "@/src/server/utils/time"

export type ApiRateLimitScope = "expand_scene"

export class ApiRateLimitError extends Error {
  retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super("请求过于频繁，请稍后再试")
    this.name = "ApiRateLimitError"
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function normalizeIdentifier(identifier: string) {
  return identifier.trim().toLowerCase().slice(0, 191)
}

function secondsAgoSql(seconds: number) {
  return toBeijingSqlDateTime(new Date(Date.now() - seconds * 1000))
}

async function countRecentEvents(input: {
  scope: ApiRateLimitScope
  identifier?: string
  clientIp?: string | null
  boundary: string
}) {
  const conditions = [
    eq(apiRateEvents.scope, input.scope),
    gte(apiRateEvents.createdAt, input.boundary),
  ]

  if (input.identifier) {
    conditions.push(
      eq(apiRateEvents.identifier, normalizeIdentifier(input.identifier)),
    )
  } else if (input.clientIp) {
    conditions.push(eq(apiRateEvents.clientIp, input.clientIp))
  } else {
    return 0
  }

  const [result] = await db
    .select({ total: count() })
    .from(apiRateEvents)
    .where(and(...conditions))

  return Number(result?.total ?? 0)
}

export async function recordApiRateLimitedEvent(input: {
  scope: ApiRateLimitScope
  identifier: string
  clientIp?: string | null
  windowSeconds: number
  maxPerIdentifier: number
  maxPerIp?: number
}) {
  await ensureDatabaseSchema()

  const boundary = secondsAgoSql(input.windowSeconds)
  const identifier = normalizeIdentifier(input.identifier)
  const [identifierCount, ipCount] = await Promise.all([
    countRecentEvents({
      scope: input.scope,
      identifier,
      boundary,
    }),
    input.clientIp && input.maxPerIp
      ? countRecentEvents({
          scope: input.scope,
          clientIp: input.clientIp,
          boundary,
        })
      : Promise.resolve(0),
  ])

  if (
    identifierCount >= input.maxPerIdentifier ||
    (input.maxPerIp !== undefined && ipCount >= input.maxPerIp)
  ) {
    throw new ApiRateLimitError(input.windowSeconds)
  }

  await db.insert(apiRateEvents).values({
    scope: input.scope,
    identifier,
    clientIp: input.clientIp ?? null,
    createdAt: nowIso(),
  })

  const [updatedIdentifierCount, updatedIpCount] = await Promise.all([
    countRecentEvents({
      scope: input.scope,
      identifier,
      boundary,
    }),
    input.clientIp && input.maxPerIp
      ? countRecentEvents({
          scope: input.scope,
          clientIp: input.clientIp,
          boundary,
        })
      : Promise.resolve(0),
  ])

  if (
    updatedIdentifierCount > input.maxPerIdentifier ||
    (input.maxPerIp !== undefined && updatedIpCount > input.maxPerIp)
  ) {
    throw new ApiRateLimitError(input.windowSeconds)
  }
}
