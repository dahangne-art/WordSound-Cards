import "server-only"

import { and, desc, eq, like } from "drizzle-orm"

import { getGenerationCost } from "@/lib/packages"
import { DEFAULT_PROVIDER } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { generationRecords, users } from "@/src/server/db/schema"
import { expandSceneTopic } from "@/src/server/integrations/ai/expand-scene"
import {
  ImageGenerationError,
  generateVocabularyCardImage,
} from "@/src/server/integrations/ai/generate-vocab-card"
import {
  getPublicGenerationErrorMessage,
  sanitizePublicGenerationErrorMessage,
} from "@/src/server/integrations/ai/image-error-format"
import { persistGeneratedImage } from "@/src/server/integrations/storage"
import { normalizeVipState } from "@/src/server/services/membership-service"
import { applyWalletChange, getWalletByUserId } from "@/src/server/services/wallet-service"
import { createGenerationNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  type GenerateImageAttempt,
  isImageAspectRatio,
  isImageProvider,
  type CardStyle,
  type GenerationStatus,
  type ImageAspectRatio,
  type ImageGenerationUpstream,
  type ImageProvider,
  type StoredImageProvider,
} from "@/types/generator"

export type GenerationRecordRow = typeof generationRecords.$inferSelect
type GenerationRecordPublicRow = Pick<
  GenerationRecordRow,
  | "id"
  | "generationNo"
  | "batchId"
  | "batchIndex"
  | "topic"
  | "style"
  | "provider"
  | "imageUrl"
  | "costCredits"
  | "status"
  | "watermarkEnabled"
  | "errorMessage"
  | "downloadFileName"
  | "createdAt"
  | "updatedAt"
>

function getDownloadProviderLabel(provider?: StoredImageProvider | string | null) {
  if (provider === "openai" || provider === "gemini") return "Auto"
  if (provider === "jimeng") return "Jimeng"
  return "AI"
}

function sanitizeDownloadTopic(topic: string) {
  const cleaned = topic
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()

  if (!cleaned) {
    return "vocab-card"
  }

  return Array.from(cleaned).slice(0, 40).join("")
}

function formatDownloadDate(value?: string | null) {
  if (!value) {
    return new Date().toISOString().slice(0, 10).replace(/-/g, "")
  }

  const compact = value.slice(0, 10).replace(/\D/g, "")
  return compact || new Date().toISOString().slice(0, 10).replace(/-/g, "")
}

export function buildGenerationDownloadFileName(input: {
  topic: string
  provider?: StoredImageProvider | string | null
  createdAt?: string | null
  batchIndex?: number | null
}) {
  const prefix =
    typeof input.batchIndex === "number"
      ? `${String(input.batchIndex).padStart(2, "0")}-`
      : ""
  const topic = sanitizeDownloadTopic(input.topic)
  const provider = getDownloadProviderLabel(input.provider)
  const date = formatDownloadDate(input.createdAt)

  return `${prefix}${topic}-${provider}-${date}.png`
}

function isBase64DataUrl(value: unknown) {
  return typeof value === "string" && /^data:[^;]+;base64,/i.test(value)
}

function removeBase64DataUrls(value: unknown): unknown {
  if (isBase64DataUrl(value)) {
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

export function sanitizeGenerationDetailPayload(value: unknown) {
  return removeBase64DataUrls(value) as Record<string, unknown> | null
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined
}

function sanitizeAttempt(value: unknown): GenerateImageAttempt | null {
  if (!value || typeof value !== "object") return null

  const record = value as Record<string, unknown>
  const upstream = asString(record.upstream) as ImageGenerationUpstream | undefined
  const model = asString(record.model)

  if (!upstream || !model) return null

  return {
    upstream,
    attempt: asNumber(record.attempt) ?? 1,
    ok: record.ok === true,
    model,
    requestId: asString(record.requestId) ?? null,
    status: asNumber(record.status),
    contentType: asString(record.contentType) ?? null,
    error: asString(record.error)?.slice(0, 500) ?? null,
    durationMs: asNumber(record.durationMs),
    endpoint: asString(record.endpoint),
  }
}

function getGenerationResultSummary(
  generateResult?: Record<string, unknown> | null,
) {
  if (!generateResult) {
    return {}
  }

  const attempts = Array.isArray(generateResult.attempts)
    ? generateResult.attempts
        .map((attempt) => sanitizeAttempt(attempt))
        .filter((attempt): attempt is GenerateImageAttempt => Boolean(attempt))
    : undefined

  return {
    upstream: asString(generateResult.upstream) as
      | ImageGenerationUpstream
      | undefined,
    model: asString(generateResult.model),
    attempts,
  }
}

export function getSanitizedGenerationResultSummary(
  generateResult?: Record<string, unknown> | null,
) {
  return getGenerationResultSummary(generateResult)
}

export function serializeGenerationRecord(record: GenerationRecordPublicRow) {
  return {
    id: String(record.id),
    generationNo: record.generationNo,
    batchId: record.batchId ? String(record.batchId) : null,
    batchIndex: record.batchIndex,
    topic: record.topic,
    style: record.style,
    provider: record.provider,
    imageUrl: record.imageUrl,
    cost: record.costCredits,
    status: record.status as GenerationStatus,
    watermarkEnabled: Boolean(record.watermarkEnabled),
    errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
    downloadFileName: record.downloadFileName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function getStoredAspectRatio(
  inputPayload?: Record<string, unknown> | null,
): ImageAspectRatio {
  const value = inputPayload?.aspectRatio
  return isImageAspectRatio(value) ? value : DEFAULT_IMAGE_ASPECT_RATIO
}

export async function createGeneration(input: {
  userId: number
  topic: string
  style: CardStyle
  requestId: string
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
}) {
  await ensureDatabaseSchema()

  const provider = input.provider ?? DEFAULT_PROVIDER
  const aspectRatio = isImageAspectRatio(input.aspectRatio)
    ? input.aspectRatio
    : DEFAULT_IMAGE_ASPECT_RATIO
  const costCredits = getGenerationCost(provider)
  const topic = input.topic.trim()

  if (!topic) {
    throw new Error("请输入场景或主题")
  }

  const [existing] = await db
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.userId, input.userId),
        eq(generationRecords.requestId, input.requestId),
      ),
    )
    .limit(1)

  if (existing) {
    return {
      record: existing,
      shouldProcess: false,
    }
  }

  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < costCredits) {
    throw new Error(`余额不足，生成一张需要 ${costCredits} credits`)
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
  if (!user) {
    throw new Error("用户不存在")
  }
  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })
  const watermarkEnabled = Boolean(
    user.watermarkEnabled && membership.isVipActive && user.watermarkLogoUrl,
  )

  const now = nowIso()
  const generationNo = createGenerationNo()

  const created = await db.transaction(async (tx) => {
    await tx.insert(generationRecords).values({
      generationNo,
      requestId: input.requestId,
      userId: input.userId,
      batchId: null,
      batchIndex: null,
      topic,
      style: input.style,
      provider,
      costCredits,
      status: "processing",
      imageUrl: null,
      watermarkEnabled: watermarkEnabled ? 1 : 0,
      watermarkedImageUrl: null,
      watermarkRenderVersion: null,
      watermarkRenderedAt: null,
      inputPayload: {
        topic,
        style: input.style,
        provider,
        aspectRatio,
        watermarkEnabled,
      },
      expandResult: null,
      generateResult: null,
      errorMessage: null,
      downloadFileName: buildGenerationDownloadFileName({
        topic,
        provider,
        createdAt: now,
      }),
      queuedAt: null,
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    const [inserted] = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.generationNo, generationNo))
      .limit(1)

    if (!inserted) {
      throw new Error("生成记录创建失败")
    }

    await applyWalletChange(tx, {
      userId: input.userId,
      changeType: "generation_consume",
      direction: "out",
      credits: costCredits,
      relatedGenerationId: inserted.id,
      remark: `生成单词卡片：${topic}`,
    })

    return inserted
  })

  return {
    record: created,
    shouldProcess: true,
  }
}

export async function processGeneration(recordId: number) {
  await ensureDatabaseSchema()

  const claimed = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.id, recordId))
      .limit(1)
      .for("update")

    if (!locked) {
      throw new Error("生成记录不存在")
    }

    if (locked.status !== "processing" && locked.status !== "queued") {
      return {
        record: locked,
        shouldProcess: false,
      }
    }

    if (locked.status === "processing" && locked.startedAt) {
      return {
        record: locked,
        shouldProcess: false,
      }
    }

    const startedAt = nowIso()
    await tx
      .update(generationRecords)
      .set({
        status: "processing",
        startedAt,
        updatedAt: startedAt,
      })
      .where(eq(generationRecords.id, locked.id))

    return {
      record: {
        ...locked,
        status: "processing",
        startedAt,
        updatedAt: startedAt,
      },
      shouldProcess: true,
    }
  })

  if (!claimed.shouldProcess) {
    return claimed.record
  }

  const processingRecord = claimed.record

  const provider = isImageProvider(processingRecord.provider)
    ? processingRecord.provider
    : DEFAULT_PROVIDER
  const aspectRatio = getStoredAspectRatio(processingRecord.inputPayload)
  const totalStartedAt = Date.now()
  const timings: {
    expandMs: number | null
    generateMs: number | null
    persistMs: number | null
    totalMs: number | null
  } = {
    expandMs: null,
    generateMs: null,
    persistMs: null,
    totalMs: null,
  }

  try {
    const expandStartedAt = Date.now()
    const expanded = await expandSceneTopic(processingRecord.topic)
    timings.expandMs = Date.now() - expandStartedAt

    const generateStartedAt = Date.now()
    const generated = await generateVocabularyCardImage({
      scene: expanded,
      style: processingRecord.style as CardStyle,
      provider,
      aspectRatio,
    })
    timings.generateMs = Date.now() - generateStartedAt

    const persistStartedAt = Date.now()
    const imageUrl = await persistGeneratedImage(
      generated.imageUrl,
      processingRecord.generationNo,
    )
    timings.persistMs = Date.now() - persistStartedAt
    timings.totalMs = Date.now() - totalStartedAt

    await db
      .update(generationRecords)
      .set({
        provider: generated.provider,
        status: "success",
        imageUrl,
        expandResult: expanded as unknown as Record<string, unknown>,
        generateResult: {
          ...(sanitizeGenerationDetailPayload(generated) ?? {}),
          timings,
        },
        errorMessage: null,
        completedAt: nowIso(),
        updatedAt: nowIso(),
      })
      .where(eq(generationRecords.id, processingRecord.id))

    const [finalRecord] = await db
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.id, processingRecord.id))
      .limit(1)

    if (!finalRecord) {
      throw new Error("生成记录读取失败")
    }

    return finalRecord
  } catch (error) {
    timings.totalMs = Date.now() - totalStartedAt

    await db.transaction(async (tx) => {
      await tx
        .update(generationRecords)
        .set({
          status: "failed",
          generateResult:
            error instanceof ImageGenerationError
              ? ({
                  upstream: error.upstream,
                  attempts: error.attempts,
                  timings,
                } as Record<string, unknown>)
              : ({
                  timings,
                } as Record<string, unknown>),
          errorMessage: getPublicGenerationErrorMessage(error),
          completedAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(generationRecords.id, processingRecord.id))

      await applyWalletChange(tx, {
        userId: processingRecord.userId,
        changeType: "generation_refund",
        direction: "in",
        credits: processingRecord.costCredits,
        relatedGenerationId: processingRecord.id,
        remark: `生成失败退回：${processingRecord.topic}`,
      })
    })

    throw error
  }
}

export async function listGenerationsByUser(userId: number, page = 1, pageSize = 20) {
  await ensureDatabaseSchema()

  const offset = (page - 1) * pageSize
  return db
    .select({
      id: generationRecords.id,
      generationNo: generationRecords.generationNo,
      batchId: generationRecords.batchId,
      batchIndex: generationRecords.batchIndex,
      topic: generationRecords.topic,
      style: generationRecords.style,
      provider: generationRecords.provider,
      imageUrl: generationRecords.imageUrl,
      costCredits: generationRecords.costCredits,
      status: generationRecords.status,
      watermarkEnabled: generationRecords.watermarkEnabled,
      errorMessage: generationRecords.errorMessage,
      downloadFileName: generationRecords.downloadFileName,
      createdAt: generationRecords.createdAt,
      updatedAt: generationRecords.updatedAt,
    })
    .from(generationRecords)
    .where(eq(generationRecords.userId, userId))
    .orderBy(desc(generationRecords.createdAt))
    .limit(pageSize)
    .offset(offset)
}

export async function getGenerationByNo(generationNo: string, userId?: number) {
  await ensureDatabaseSchema()

  const conditions = [eq(generationRecords.generationNo, generationNo)]
  if (typeof userId === "number") {
    conditions.push(eq(generationRecords.userId, userId))
  }

  const [record] = await db
    .select()
    .from(generationRecords)
    .where(and(...conditions))
    .limit(1)

  return record ?? null
}

export async function listAdminGenerations(filters?: {
  userId?: number
  email?: string
  status?: string
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = (page - 1) * pageSize
  const conditions = []
  if (filters?.userId) {
    conditions.push(eq(generationRecords.userId, filters.userId))
  }
  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.status) {
    conditions.push(eq(generationRecords.status, filters.status))
  }

  const rows = await db
    .select({
      id: generationRecords.id,
      generationNo: generationRecords.generationNo,
      userId: generationRecords.userId,
      email: users.email,
      topic: generationRecords.topic,
      style: generationRecords.style,
      provider: generationRecords.provider,
      costCredits: generationRecords.costCredits,
      status: generationRecords.status,
      imageUrl: generationRecords.imageUrl,
      generateResult: generationRecords.generateResult,
      errorMessage: generationRecords.errorMessage,
      createdAt: generationRecords.createdAt,
    })
    .from(generationRecords)
    .innerJoin(users, eq(users.id, generationRecords.userId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(generationRecords.createdAt))
    .limit(pageSize)
    .offset(offset)

  return rows.map((record) => ({
    ...record,
    ...getGenerationResultSummary(record.generateResult),
    errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
  }))
}
