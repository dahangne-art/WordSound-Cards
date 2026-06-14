import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { generationRecords } from "@/src/server/db/schema"
import type {
  ImageGenerationUpstream,
  SuperadminGenerationAttemptDiagnostics,
} from "@/types/generator"

type GenerationRow = typeof generationRecords.$inferSelect

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function removeBase64DataUrls(value: unknown): unknown {
  if (typeof value === "string" && /^data:[^;]+;base64,/i.test(value)) {
    return null
  }

  if (Array.isArray(value)) {
    return value.map((item) => removeBase64DataUrls(item))
  }

  if (!value || typeof value !== "object") {
    return value
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      removeBase64DataUrls(item),
    ]),
  )
}

function sanitizeJson(value: unknown) {
  return removeBase64DataUrls(value) as Record<string, unknown> | null
}

function sanitizeAttemptDiagnostics(
  value: unknown,
): SuperadminGenerationAttemptDiagnostics | null {
  const item = asRecord(value)
  if (!item) return null

  const upstream = asString(item.upstream)
  const model = asString(item.model)

  return {
    upstream: upstream as ImageGenerationUpstream | string | null,
    attempt: asNumber(item.attempt),
    ok: item.ok === true,
    model,
    status: asNumber(item.status),
    contentType: asString(item.contentType),
    error: asString(item.error)?.slice(0, 1000) ?? null,
    durationMs: asNumber(item.durationMs),
    requestedCount: asNumber(item.requestedCount),
    returnedCount: asNumber(item.returnedCount),
    requestMode: asString(item.requestMode),
    referenceImageCount: asNumber(item.referenceImageCount),
    endpoint: asString(item.endpoint),
    requestId: asString(item.requestId),
  }
}

function getGenerateDiagnostics(generateResult: Record<string, unknown> | null) {
  if (!generateResult) {
    return null
  }

  const attempts = Array.isArray(generateResult.attempts)
    ? generateResult.attempts
        .map((attempt) => sanitizeAttemptDiagnostics(attempt))
        .filter(
          (
            attempt,
          ): attempt is SuperadminGenerationAttemptDiagnostics =>
            Boolean(attempt),
        )
    : []

  return {
    model: asString(generateResult.model),
    upstream: asString(generateResult.upstream),
    requestId: asString(generateResult.requestId),
    prompt: asString(generateResult.prompt),
    warning: asString(generateResult.warning),
    aspectRatio: asString(generateResult.aspectRatio),
    requestedSize: asString(generateResult.requestedSize),
    timings: sanitizeJson(generateResult.timings),
    attempts,
  }
}

function serializeGenerationDiagnostics(row: GenerationRow) {
  return {
    generationNo: row.generationNo,
    title: row.topic,
    topic: row.topic,
    status: row.status,
    style: row.style,
    provider: row.provider,
    imageUrl: row.imageUrl,
    cost: row.costCredits,
    qualityStatus: row.qualityStatus,
    billingMode: row.billingMode,
    requestId: row.requestId,
    variantGroupNo: row.variantGroupNo,
    variantIndex: row.variantIndex,
    variantCount: row.variantCount,
    batchIndex: row.batchIndex,
    regenerationIndex: row.regenerationIndex,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    input: sanitizeJson(row.inputPayload),
    expandedScene: sanitizeJson(row.expandResult),
    generation: getGenerateDiagnostics(row.generateResult),
    interactiveMap: row.interactiveMap,
  }
}

export async function getSuperadminGenerationDiagnostics(generationNo: string) {
  const [row] = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.generationNo, generationNo))
    .limit(1)

  return row ? serializeGenerationDiagnostics(row) : null
}

export function auditSuperadminGenerationDiagnosticsAccess(input: {
  generationNo: string
  sessionNonce?: string | null
}) {
  console.info("[superadmin-diagnostics] generation diagnostics viewed:", {
    generationNo: input.generationNo,
    sessionNonce: input.sessionNonce ?? null,
    at: new Date().toISOString(),
  })
}
