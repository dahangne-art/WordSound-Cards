import "server-only"

import { and, asc, count, desc, eq, inArray, isNull, like } from "drizzle-orm"

import {
  getGenerationCost,
  getGenerationVariantTotalCost,
  getGenerationVariantUnitCosts,
  isGenerationVariantCount,
  type GenerationVariantCount,
} from "@/lib/packages"
import { DEFAULT_PROVIDER } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { generationRecords, users } from "@/src/server/db/schema"
import { expandSceneTopic } from "@/src/server/integrations/ai/expand-scene"
import {
  ImageGenerationError,
  generateGeneralImages,
  generateGeneralImage,
  generateVocabularyCardImages,
  generateVocabularyCardImage,
  isVocabularyCardMultiImageForceMode,
  shouldAttemptVocabularyCardMultiImageGeneration,
} from "@/src/server/integrations/ai/generate-vocab-card"
import {
  getPublicGenerationErrorMessage,
  sanitizePublicGenerationErrorMessage,
} from "@/src/server/integrations/ai/image-error-format"
import { persistGeneratedImage } from "@/src/server/integrations/storage"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { normalizeVipState } from "@/src/server/services/membership-service"
import {
  applyWalletChange,
  applyWalletRefundFromOriginalConsume,
  getWalletByUserId,
} from "@/src/server/services/wallet-service"
import { serializeUserGeneration } from "@/src/server/services/generation-response-serializers"
import { syncFeedbackCaseAfterGenerationProcessed } from "@/src/server/services/generation-feedback-service"
import { buildAndSaveGenerationInteractiveMapWithRetry } from "@/src/server/services/generation-interactive-map-service"
import {
  createGenerationNo,
  createGenerationVariantGroupNo,
} from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { compactBeijingDate, nowIso } from "@/src/server/utils/time"
import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  type GenerateImageAttempt,
  type GenerateImageResponse,
  type GenerateImagesResponse,
  type GenerationType,
  normalizeGenerationType,
  isImageAspectRatio,
  isImageProvider,
  type CardStyle,
  type GenerationVariantGroupStatus,
  type GenerationStatus,
  type ImageAspectRatio,
  type ImageGenerationUpstream,
  type ImageProvider,
  type StoredImageProvider,
} from "@/types/generator"

export type GenerationRecordRow = typeof generationRecords.$inferSelect
type UserRow = typeof users.$inferSelect
type GenerationRecordPublicRow = Pick<
  GenerationRecordRow,
  | "id"
  | "generationNo"
  | "batchId"
  | "batchIndex"
  | "variantGroupNo"
  | "variantIndex"
  | "variantCount"
  | "variantTotalCostCredits"
  | "sourceGenerationId"
  | "rootGenerationId"
  | "feedbackCaseId"
  | "regenerationIndex"
  | "billingMode"
  | "qualityStatus"
  | "generationType"
  | "topic"
  | "style"
  | "provider"
  | "imageUrl"
  | "costCredits"
  | "status"
  | "watermarkEnabled"
  | "inputPayload"
  | "interactiveMap"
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
    return compactBeijingDate()
  }

  const compact = value.slice(0, 10).replace(/\D/g, "")
  return compact || compactBeijingDate()
}

function resolveGenerationWatermark(input: {
  watermarkEnabled?: boolean
  user: UserRow
  isVipActive: boolean
}) {
  if (input.watermarkEnabled === undefined) {
    return Boolean(
      input.user.watermarkEnabled &&
        input.isVipActive &&
        input.user.watermarkLogoUrl,
    )
  }

  if (!input.watermarkEnabled) return false

  if (!input.isVipActive) {
    throw new Error("开通 VIP 后可启用机构水印")
  }

  if (!input.user.watermarkLogoUrl) {
    throw new Error("请先到设置里上传机构 Logo")
  }

  return true
}

export function buildGenerationDownloadFileName(input: {
  topic: string
  generationType?: GenerationType | string | null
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

  const typePrefix = input.generationType === "image" ? "image" : "vocab-card"
  return `${prefix}${typePrefix}-${topic}-${provider}-${date}.png`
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
    status: asNumber(record.status),
    contentType: asString(record.contentType) ?? null,
    error: asString(record.error)?.slice(0, 500) ?? null,
    durationMs: asNumber(record.durationMs),
    requestedCount: asNumber(record.requestedCount),
    returnedCount: asNumber(record.returnedCount),
    requestMode: asString(record.requestMode) ?? null,
    referenceImageCount: asNumber(record.referenceImageCount),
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
    variantGroupNo: record.variantGroupNo,
    variantIndex: record.variantIndex,
    variantCount: record.variantCount,
    variantTotalCostCredits: record.variantTotalCostCredits,
    sourceGenerationId: record.sourceGenerationId
      ? String(record.sourceGenerationId)
      : null,
    rootGenerationId: record.rootGenerationId
      ? String(record.rootGenerationId)
      : null,
    feedbackCaseId: record.feedbackCaseId ? String(record.feedbackCaseId) : null,
    regenerationIndex: record.regenerationIndex,
    billingMode: record.billingMode,
    qualityStatus: record.qualityStatus,
    generationType: getRecordGenerationType(record),
    topic: record.topic,
    style: record.style,
    provider: record.provider,
    imageUrl: record.imageUrl,
    cost: record.costCredits,
    status: record.status as GenerationStatus,
    watermarkEnabled: Boolean(record.watermarkEnabled),
    interactiveMap: record.interactiveMap,
    errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
    downloadFileName: record.downloadFileName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function getVariantGroupNo(record: GenerationRecordPublicRow) {
  return (
    record.variantGroupNo ||
    asString(record.inputPayload?.variantGroupNo) ||
    record.generationNo
  )
}

function getRecordGenerationType(
  record: Pick<GenerationRecordRow, "generationType" | "inputPayload">,
): GenerationType {
  return normalizeGenerationType(
    record.generationType || record.inputPayload?.generationType,
  )
}

function getRecordPrompt(record: GenerationRecordRow) {
  const prompt = record.inputPayload?.prompt
  return typeof prompt === "string" && prompt.trim()
    ? prompt.trim()
    : record.topic.trim()
}

function getVariantIndex(record: GenerationRecordPublicRow) {
  return (
    record.variantIndex ??
    asNumber(record.inputPayload?.variantIndex) ??
    record.batchIndex ??
    1
  )
}

function getVariantCount(record: GenerationRecordPublicRow) {
  return (
    record.variantCount ??
    asNumber(record.inputPayload?.variantCount) ??
    1
  )
}

function getVariantTotalCostCredits(
  record: GenerationRecordPublicRow,
  groupItems: GenerationRecordPublicRow[],
) {
  return (
    record.variantTotalCostCredits ??
    asNumber(record.inputPayload?.variantTotalCostCredits) ??
    groupItems.reduce((sum, item) => sum + item.costCredits, 0)
  )
}

function getVariantGroupStatus(counts: {
  total: number
  queued: number
  processing: number
  success: number
  failed: number
}): GenerationVariantGroupStatus {
  if (counts.total <= 0) return "failed"
  if (counts.success === counts.total) return "success"
  if (counts.failed === counts.total) return "failed"
  if (counts.queued === counts.total) return "queued"
  if (counts.queued + counts.processing > 0) return "processing"
  if (counts.success > 0 && counts.failed > 0) return "partial_success"
  return "failed"
}

function serializeGenerationVariantGroup(items: GenerationRecordPublicRow[]) {
  const sortedItems = [...items].sort(
    (left, right) => getVariantIndex(left) - getVariantIndex(right),
  )
  const first = sortedItems[0]
  if (!first) return null

  const counts = sortedItems.reduce(
    (acc, item) => {
      if (item.status === "queued") acc.queued += 1
      else if (item.status === "processing") acc.processing += 1
      else if (item.status === "success") acc.success += 1
      else if (item.status === "failed") acc.failed += 1
      return acc
    },
    {
      queued: 0,
      processing: 0,
      success: 0,
      failed: 0,
    },
  )
  const total = Math.max(getVariantCount(first), sortedItems.length)
  const totalCostCredits = getVariantTotalCostCredits(first, sortedItems)
  const refundedCredits = sortedItems
    .filter((item) => item.status === "failed")
    .reduce((sum, item) => sum + item.costCredits, 0)
  const updatedAt = sortedItems.reduce(
    (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
    first.updatedAt,
  )

  return {
    variantGroupNo: getVariantGroupNo(first),
    title: first.topic,
    generationType: getRecordGenerationType(first),
    topic: first.topic,
    style: first.style,
    provider: first.provider as StoredImageProvider,
    status: getVariantGroupStatus({
      ...counts,
      total,
    }),
    variantCount: total,
    successCount: counts.success,
    failedCount: counts.failed,
    processingCount: counts.processing,
    queuedCount: counts.queued,
    totalCostCredits,
    refundedCredits,
    createdAt: first.createdAt,
    updatedAt,
    items: sortedItems.map((item) => ({
      ...serializeUserGeneration(item, {
        variantGroupNo: getVariantGroupNo(item),
        variantIndex: getVariantIndex(item),
        variantCount: getVariantCount(item),
      }),
      provider: item.provider as StoredImageProvider,
      status: item.status as GenerationStatus,
      variantIndex: getVariantIndex(item),
      variantCount: getVariantCount(item),
    })),
  }
}

function buildVariantRequestIds(requestId: string, count: GenerationVariantCount) {
  return Array.from({ length: count }, (_, index) =>
    `${requestId}-${String(index + 1).padStart(2, "0")}`,
  )
}

function sortRecordsByRequestId<T extends { requestId: string }>(
  records: T[],
  requestIds: string[],
) {
  const order = new Map(requestIds.map((requestId, index) => [requestId, index]))
  return [...records].sort(
    (left, right) =>
      (order.get(left.requestId) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(right.requestId) ?? Number.MAX_SAFE_INTEGER),
  )
}

function getStoredAspectRatio(
  inputPayload?: Record<string, unknown> | null,
): ImageAspectRatio {
  const value = inputPayload?.aspectRatio
  return isImageAspectRatio(value) ? value : DEFAULT_IMAGE_ASPECT_RATIO
}

function getStoredReferenceImageUrls(
  inputPayload?: Record<string, unknown> | null,
) {
  const value = inputPayload?.referenceImageUrls
  if (!Array.isArray(value)) return []

  const urls: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== "string") continue
    const url = item.trim()
    if (!url || seen.has(url)) continue
    seen.add(url)
    urls.push(url)
    if (urls.length >= 4) break
  }
  return urls
}

function getRefundRemark(record: GenerationRecordRow) {
  const variantIndex =
    record.variantIndex ?? asNumber(record.inputPayload?.variantIndex)
  const variantCount =
    record.variantCount ?? asNumber(record.inputPayload?.variantCount)

  if (
    record.batchId &&
    record.batchIndex &&
    variantIndex &&
    variantCount &&
    variantCount > 1
  ) {
    return `批量候选图生成失败退回 第 ${record.batchIndex} 个主题候选 ${variantIndex}/${variantCount}：${record.topic}`
  }

  if (variantIndex && variantCount && variantCount > 1) {
    return `候选图生成失败退回 ${variantIndex}/${variantCount}：${record.topic}`
  }

  return `生成失败退回：${record.topic}`
}

function isPendingGenerationRecord(record: GenerationRecordRow) {
  return (
    record.status === "queued" ||
    (record.status === "processing" && !record.startedAt)
  )
}

async function tryBuildGenerationInteractiveMap(
  recordId: number,
  generationNo: string,
) {
  try {
    await buildAndSaveGenerationInteractiveMapWithRetry(recordId, {
      generationNo,
    })
  } catch (error) {
    console.warn("[generation] interactive map build skipped after success:", {
      generationNo,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

async function persistAndVerifyGeneratedImage(
  imageUrl: string,
  fileName: string,
) {
  const storedImageUrl = await persistGeneratedImage(imageUrl, fileName)
  await resolveImageAsset(storedImageUrl)
  return storedImageUrl
}

function sortGenerationRecordsByVariantIndex<T extends GenerationRecordRow>(
  records: T[],
) {
  return [...records].sort(
    (left, right) =>
      (left.variantIndex ?? asNumber(left.inputPayload?.variantIndex) ?? 1) -
      (right.variantIndex ?? asNumber(right.inputPayload?.variantIndex) ?? 1),
  )
}

function shouldRequireSingleMultiImageRequest(records: GenerationRecordRow[]) {
  const first = records[0]
  if (!first || records.length <= 1) return false

  return getRecordGenerationType(first) === "image"
}

function getRecordAspectRatio(record: GenerationRecordRow) {
  return getStoredAspectRatio(record.inputPayload)
}

function canUseSingleMultiImageRequest(records: GenerationRecordRow[]) {
  const first = records[0]
  if (!first || records.length <= 1) return false

  const provider = isImageProvider(first.provider) ? first.provider : DEFAULT_PROVIDER
  const aspectRatio = getRecordAspectRatio(first)
  const generationType = getRecordGenerationType(first)

  return records.every(
    (record) =>
      record.userId === first.userId &&
      record.topic === first.topic &&
      record.style === first.style &&
      getRecordGenerationType(record) === generationType &&
      (generationType !== "image" || getRecordPrompt(record) === getRecordPrompt(first)) &&
      (generationType !== "image" ||
        getStoredReferenceImageUrls(record.inputPayload).join("\n") ===
          getStoredReferenceImageUrls(first.inputPayload).join("\n")) &&
      (isImageProvider(record.provider) ? record.provider : DEFAULT_PROVIDER) ===
        provider &&
      getRecordAspectRatio(record) === aspectRatio,
  )
}

async function getGenerationRecordsByVariantGroupNo(variantGroupNo: string) {
  return db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.variantGroupNo, variantGroupNo))
    .orderBy(asc(generationRecords.variantIndex))
}

async function claimGenerationVariantGroup(variantGroupNo: string) {
  const now = nowIso()

  return db.transaction(async (tx) => {
    const lockedRecords = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.variantGroupNo, variantGroupNo))
      .orderBy(asc(generationRecords.variantIndex))
      .for("update")

    const claimableRecords = lockedRecords.filter(isPendingGenerationRecord)
    if (!claimableRecords.length) return []

    await tx
      .update(generationRecords)
      .set({
        status: "processing",
        startedAt: now,
        updatedAt: now,
      })
      .where(
        inArray(
          generationRecords.id,
          claimableRecords.map((record) => record.id),
        ),
      )

    return sortGenerationRecordsByVariantIndex(
      claimableRecords.map((record) => ({
        ...record,
        status: "processing",
        startedAt: now,
        updatedAt: now,
      })),
    )
  })
}

async function resetGenerationRecordsForFallback(records: GenerationRecordRow[]) {
  if (!records.length) return

  const now = nowIso()
  await db
    .update(generationRecords)
    .set({
      status: "queued",
      interactiveMap: null,
      queuedAt: now,
      startedAt: null,
      completedAt: null,
      updatedAt: now,
    })
    .where(
      inArray(
        generationRecords.id,
        records.map((record) => record.id),
      ),
    )
}

async function markGenerationRecordFailed(
  record: GenerationRecordRow,
  error: unknown,
  generateResult?: Record<string, unknown>,
) {
  await db.transaction(async (tx) => {
    await tx
      .update(generationRecords)
      .set({
        status: "failed",
        generateResult:
          generateResult ??
          (error instanceof ImageGenerationError
            ? ({
                upstream: error.upstream,
                attempts: error.attempts,
              } as Record<string, unknown>)
            : null),
        errorMessage: getPublicGenerationErrorMessage(error),
        completedAt: nowIso(),
        updatedAt: nowIso(),
      })
      .where(eq(generationRecords.id, record.id))

    if (record.costCredits > 0) {
      await applyWalletRefundFromOriginalConsume(tx, {
        userId: record.userId,
        changeType: "generation_refund",
        credits: record.costCredits,
        relatedGenerationId: record.id,
        remark: getRefundRemark(record),
      })
    }
  })

  await syncFeedbackCaseAfterGenerationProcessed(record.id)
}

async function annotateFallbackGenerateResult(
  recordId: number,
  options: {
    fallbackReason: string
  },
) {
  const [record] = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.id, recordId))
    .limit(1)

  if (!record) return null

  const generateResult = {
    ...(sanitizeGenerationDetailPayload(record.generateResult) ?? {}),
    fallbackUsed: true,
    fallbackReason: options.fallbackReason,
  }

  await db
    .update(generationRecords)
    .set({
      generateResult,
      updatedAt: nowIso(),
    })
    .where(eq(generationRecords.id, record.id))

  await syncFeedbackCaseAfterGenerationProcessed(record.id)

  return {
    ...record,
    generateResult,
  }
}

async function processGenerationRecordsIndividually(
  records: GenerationRecordRow[],
  options?: {
    fallbackReason?: string
  },
) {
  const results = await Promise.all(
    records.map(async (record) => {
      try {
        const processed = await processGeneration(record.id)
        if (options?.fallbackReason) {
          return await annotateFallbackGenerateResult(processed.id, {
            fallbackReason: options.fallbackReason,
          })
        }

        return processed
      } catch (error) {
        if (options?.fallbackReason) {
          await annotateFallbackGenerateResult(record.id, {
            fallbackReason: options.fallbackReason,
          })
        }

        console.error("[generation] fallback record failed:", {
          generationNo: record.generationNo,
          variantGroupNo: record.variantGroupNo,
          error,
        })
        return null
      }
    }),
  )

  return results.filter((record): record is GenerationRecordRow => Boolean(record))
}

function buildSharedMultiImageGenerateResult(
  generated: GenerateImagesResponse,
  options: {
    upstreamImageIndex?: number
    fallbackUsed: boolean
    fallbackReason?: string
    timings: Record<string, number | null>
  },
) {
  const { images: _images, ...detail } = generated
  return {
    ...(sanitizeGenerationDetailPayload(detail) ?? {}),
    multiImageRequest: true,
    requestedCount: generated.requestedCount,
    returnedCount: generated.returnedCount,
    upstreamImageIndex: options.upstreamImageIndex,
    sharedRequestId: generated.requestId ?? null,
    fallbackUsed: options.fallbackUsed,
    fallbackReason: options.fallbackReason,
    timings: options.timings,
  }
}

export async function createGeneration(input: {
  userId: number
  topic: string
  prompt?: string
  generationType?: GenerationType
  galleryItemId?: string | null
  gallerySlug?: string | null
  style: CardStyle
  requestId: string
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
  watermarkEnabled?: boolean
  referenceImageUrls?: string[]
}) {
  await ensureDatabaseSchema()

  const provider = input.provider ?? DEFAULT_PROVIDER
  const generationType = normalizeGenerationType(input.generationType)
  const aspectRatio = isImageAspectRatio(input.aspectRatio)
    ? input.aspectRatio
    : DEFAULT_IMAGE_ASPECT_RATIO
  const costCredits = getGenerationCost(provider)
  const rawPrompt = input.prompt?.trim()
  const referenceImageUrls = getStoredReferenceImageUrls({
    referenceImageUrls: input.referenceImageUrls,
  })
  const topic = generationType === "image"
    ? (input.topic.trim() || rawPrompt?.slice(0, 120) || "")
    : input.topic.trim()

  if (!topic) {
    throw new Error(generationType === "image" ? "请输入图片提示词" : "请输入场景或主题")
  }
  if (generationType === "image" && !rawPrompt) {
    throw new Error("请输入图片提示词")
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
  const watermarkEnabled = resolveGenerationWatermark({
    watermarkEnabled: input.watermarkEnabled,
    user,
    isVipActive: membership.isVipActive,
  })

  const now = nowIso()
  const generationNo = createGenerationNo()
  const variantGroupNo = createGenerationVariantGroupNo()

  const created = await db.transaction(async (tx) => {
    await tx.insert(generationRecords).values({
      generationNo,
      requestId: input.requestId,
      userId: input.userId,
      batchId: null,
      batchIndex: null,
      variantGroupNo,
      variantIndex: 1,
      variantCount: 1,
      variantTotalCostCredits: costCredits,
      sourceGenerationId: null,
      rootGenerationId: null,
      feedbackCaseId: null,
      regenerationIndex: 0,
      billingMode: "normal",
      qualityStatus: "normal",
      generationType,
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
        prompt: rawPrompt ?? topic,
        generationType,
        style: input.style,
        provider,
        aspectRatio,
        watermarkEnabled,
        galleryItemId: input.galleryItemId ?? null,
        gallerySlug: input.gallerySlug ?? null,
        referenceImageUrls,
        variantGroupNo,
        variantIndex: 1,
        variantCount: 1,
        variantTotalCostCredits: costCredits,
      },
      expandResult: null,
      generateResult: null,
      errorMessage: null,
      downloadFileName: buildGenerationDownloadFileName({
        topic,
        generationType,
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
      remark:
        generationType === "image"
          ? `生成图片：${topic}`
          : `生成单词卡片：${topic}`,
    })

    return inserted
  })

  return {
    record: created,
    shouldProcess: true,
  }
}

export async function createGenerationVariants(input: {
  userId: number
  topic: string
  prompt?: string
  generationType?: GenerationType
  galleryItemId?: string | null
  gallerySlug?: string | null
  style: CardStyle
  requestId: string
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
  variantCount: GenerationVariantCount
  watermarkEnabled?: boolean
  referenceImageUrls?: string[]
}) {
  await ensureDatabaseSchema()

  const provider = input.provider ?? DEFAULT_PROVIDER
  const generationType = normalizeGenerationType(input.generationType)
  const aspectRatio = isImageAspectRatio(input.aspectRatio)
    ? input.aspectRatio
    : DEFAULT_IMAGE_ASPECT_RATIO
  const rawPrompt = input.prompt?.trim()
  const referenceImageUrls = getStoredReferenceImageUrls({
    referenceImageUrls: input.referenceImageUrls,
  })
  const topic = generationType === "image"
    ? (input.topic.trim() || rawPrompt?.slice(0, 120) || "")
    : input.topic.trim()

  if (!topic) {
    throw new Error(generationType === "image" ? "请输入图片提示词" : "请输入场景或主题")
  }
  if (generationType === "image" && !rawPrompt) {
    throw new Error("请输入图片提示词")
  }

  if (!isGenerationVariantCount(input.variantCount)) {
    throw new Error("请求参数不合法")
  }

  if (input.requestId.length + "-01".length > 64) {
    throw new Error("请求参数不合法")
  }

  const requestIds = buildVariantRequestIds(input.requestId, input.variantCount)
  const existing = await db
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.userId, input.userId),
        inArray(generationRecords.requestId, requestIds),
      ),
    )

  if (existing.length > 0) {
    if (existing.length !== input.variantCount) {
      throw new Error("生成任务已存在，请刷新后重试")
    }

    return {
      records: sortRecordsByRequestId(existing, requestIds),
      shouldProcessRecordIds: [],
      variantGroupNo: existing[0]?.variantGroupNo ?? null,
    }
  }

  const totalCostCredits = getGenerationVariantTotalCost(
    provider,
    input.variantCount,
  )
  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < totalCostCredits) {
    throw new Error(`余额不足，本次生成需要 ${totalCostCredits} credits`)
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
  const watermarkEnabled = resolveGenerationWatermark({
    watermarkEnabled: input.watermarkEnabled,
    user,
    isVipActive: membership.isVipActive,
  })

  const costs = getGenerationVariantUnitCosts(provider, input.variantCount)
  const now = nowIso()
  const variantGroupNo = createGenerationVariantGroupNo()
  const created = await db.transaction(async (tx) => {
    const insertedRecords: GenerationRecordRow[] = []

    for (let index = 0; index < input.variantCount; index += 1) {
      const generationNo = createGenerationNo()
      const variantIndex = index + 1
      const costCredits = costs[index] ?? getGenerationCost(provider)

      await tx.insert(generationRecords).values({
        generationNo,
        requestId: requestIds[index]!,
        userId: input.userId,
        batchId: null,
        batchIndex: null,
        variantGroupNo,
        variantIndex,
        variantCount: input.variantCount,
        variantTotalCostCredits: totalCostCredits,
        sourceGenerationId: null,
        rootGenerationId: null,
        feedbackCaseId: null,
        regenerationIndex: 0,
        billingMode: "normal",
        qualityStatus: "normal",
        generationType,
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
          prompt: rawPrompt ?? topic,
          generationType,
          style: input.style,
          provider,
          aspectRatio,
          watermarkEnabled,
          galleryItemId: input.galleryItemId ?? null,
          gallerySlug: input.gallerySlug ?? null,
          referenceImageUrls,
          variantCount: input.variantCount,
          variantIndex,
          variantGroupNo,
          variantRequestId: input.requestId,
          variantTotalCostCredits: totalCostCredits,
        },
        expandResult: null,
        generateResult: null,
        errorMessage: null,
        downloadFileName: buildGenerationDownloadFileName({
          topic,
          generationType,
          provider,
          createdAt: now,
          batchIndex: variantIndex,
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
        remark: `多图生成 ${variantIndex}/${input.variantCount}：${topic}`,
      })

      insertedRecords.push(inserted)
    }

    return insertedRecords
  })

  return {
    records: created,
    shouldProcessRecordIds: created.map((record) => record.id),
    variantGroupNo,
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
    const generationType = getRecordGenerationType(processingRecord)
    let generatedImage: GenerateImageResponse
    let expanded: Awaited<ReturnType<typeof expandSceneTopic>> | null = null

    if (generationType === "image") {
      const generateStartedAt = Date.now()
      generatedImage = await generateGeneralImage({
        prompt: getRecordPrompt(processingRecord),
        stylePreset: processingRecord.style,
        provider,
        aspectRatio,
        referenceImageUrls: getStoredReferenceImageUrls(
          processingRecord.inputPayload,
        ),
      })
      timings.generateMs = Date.now() - generateStartedAt
    } else {
      const expandStartedAt = Date.now()
      expanded = await expandSceneTopic(processingRecord.topic)
      timings.expandMs = Date.now() - expandStartedAt

      const generateStartedAt = Date.now()
      generatedImage = await generateVocabularyCardImage({
        scene: expanded,
        style: processingRecord.style as CardStyle,
        provider,
        aspectRatio,
      })
      timings.generateMs = Date.now() - generateStartedAt
    }

    const persistStartedAt = Date.now()
    const imageUrl = await persistAndVerifyGeneratedImage(
      generatedImage.imageUrl,
      processingRecord.generationNo,
    )
    timings.persistMs = Date.now() - persistStartedAt
    timings.totalMs = Date.now() - totalStartedAt
    const generateResult = {
      ...(sanitizeGenerationDetailPayload(generatedImage) ?? {}),
      timings,
    }

    await db
      .update(generationRecords)
      .set({
        provider: generatedImage.provider,
        status: "success",
        imageUrl,
        expandResult:
          generationType === "image"
            ? null
            : (expanded as unknown as Record<string, unknown>),
        generateResult,
        ...(generationType === "image" ? { interactiveMap: null } : {}),
        errorMessage: null,
        completedAt: nowIso(),
        updatedAt: nowIso(),
      })
      .where(eq(generationRecords.id, processingRecord.id))

    await syncFeedbackCaseAfterGenerationProcessed(processingRecord.id)
    if (generationType === "vocab_card") {
      await tryBuildGenerationInteractiveMap(
        processingRecord.id,
        processingRecord.generationNo,
      )
    }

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

      if (processingRecord.costCredits > 0) {
        await applyWalletRefundFromOriginalConsume(tx, {
          userId: processingRecord.userId,
          changeType: "generation_refund",
          credits: processingRecord.costCredits,
          relatedGenerationId: processingRecord.id,
          remark: getRefundRemark(processingRecord),
        })
      }
    })

    await syncFeedbackCaseAfterGenerationProcessed(processingRecord.id)

    throw error
  }
}

export async function processGenerationVariantGroup(input: {
  variantGroupNo: string
}) {
  await ensureDatabaseSchema()

  const initialRecords = await getGenerationRecordsByVariantGroupNo(
    input.variantGroupNo,
  )
  if (!initialRecords.length) return []

  const pendingRecords = sortGenerationRecordsByVariantIndex(
    initialRecords.filter(isPendingGenerationRecord),
  )
  if (!pendingRecords.length) {
    return initialRecords
  }

  const shouldUseMultiImageRequest =
    pendingRecords.length > 1 &&
    shouldAttemptVocabularyCardMultiImageGeneration() &&
    canUseSingleMultiImageRequest(pendingRecords)

  if (!shouldUseMultiImageRequest) {
    await processGenerationRecordsIndividually(pendingRecords)
    return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
  }

  const requireSingleMultiImageRequest =
    shouldRequireSingleMultiImageRequest(pendingRecords)

  const claimedRecords = await claimGenerationVariantGroup(input.variantGroupNo)
  if (!claimedRecords.length) {
    return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
  }

  if (
    claimedRecords.length <= 1 ||
    !canUseSingleMultiImageRequest(claimedRecords)
  ) {
    if (requireSingleMultiImageRequest) {
      const error = new Error("多图请求参数不一致，无法使用同一次参考图请求生成")
      await Promise.all(
        claimedRecords.map((record) =>
          markGenerationRecordFailed(record, error, {
            multiImageRequest: true,
            requestedCount: claimedRecords.length,
            returnedCount: 0,
            fallbackUsed: false,
            fallbackReason: "multi_image_request_ineligible",
          }),
        ),
      )
    } else {
      await resetGenerationRecordsForFallback(claimedRecords)
      await processGenerationRecordsIndividually(claimedRecords, {
        fallbackReason: "multi_image_request_failed",
      })
    }
    return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
  }

  const firstRecord = claimedRecords[0]!
  const generationType = getRecordGenerationType(firstRecord)
  const provider = isImageProvider(firstRecord.provider)
    ? firstRecord.provider
    : DEFAULT_PROVIDER
  const aspectRatio = getStoredAspectRatio(firstRecord.inputPayload)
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

  let generated: GenerateImagesResponse | null = null
  let expanded: Awaited<ReturnType<typeof expandSceneTopic>> | null = null

  try {
    if (generationType === "image") {
      const generateStartedAt = Date.now()
      generated = await generateGeneralImages({
        prompt: getRecordPrompt(firstRecord),
        stylePreset: firstRecord.style,
        provider,
        aspectRatio,
        count: claimedRecords.length,
        referenceImageUrls: getStoredReferenceImageUrls(firstRecord.inputPayload),
      })
      timings.generateMs = Date.now() - generateStartedAt
    } else {
      const expandStartedAt = Date.now()
      expanded = await expandSceneTopic(firstRecord.topic)
      timings.expandMs = Date.now() - expandStartedAt

      const generateStartedAt = Date.now()
      generated = await generateVocabularyCardImages({
        scene: expanded,
        style: firstRecord.style as CardStyle,
        provider,
        aspectRatio,
        count: claimedRecords.length,
      })
      timings.generateMs = Date.now() - generateStartedAt
    }
  } catch (error) {
    timings.totalMs = Date.now() - totalStartedAt

    if (requireSingleMultiImageRequest || isVocabularyCardMultiImageForceMode()) {
      console.warn("[generation] multi-image request failed in force mode:", {
        variantGroupNo: input.variantGroupNo,
        multiImageRequest: true,
        requestedCount: claimedRecords.length,
        returnedCount: 0,
        fallbackUsed: false,
        fallbackReason: "multi_image_request_failed",
        error: getPublicGenerationErrorMessage(error),
      })

      await Promise.all(
        claimedRecords.map((record) =>
          markGenerationRecordFailed(record, error, {
            ...(error instanceof ImageGenerationError
              ? {
                  upstream: error.upstream,
                  attempts: error.attempts,
                }
              : {}),
            multiImageRequest: true,
            requestedCount: claimedRecords.length,
            returnedCount: 0,
            fallbackUsed: false,
            fallbackReason: "multi_image_request_failed",
            timings,
          }),
        ),
      )
      return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
    }

    console.warn("[generation] multi-image request failed; fallback:", {
      variantGroupNo: input.variantGroupNo,
      multiImageRequest: true,
      requestedCount: claimedRecords.length,
      returnedCount: 0,
      fallbackUsed: true,
      fallbackReason: "multi_image_request_failed",
      error: getPublicGenerationErrorMessage(error),
    })

    await resetGenerationRecordsForFallback(claimedRecords)
    await processGenerationRecordsIndividually(claimedRecords, {
      fallbackReason: "multi_image_request_failed",
    })
    return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
  }

  const returnedCount = generated.images.length
  const usableCount = Math.min(returnedCount, claimedRecords.length)
  let persistMs = 0

  console.info("[generation] multi-image request completed:", {
    variantGroupNo: input.variantGroupNo,
    upstream: generated.upstream,
    model: generated.model,
    requestId: generated.requestId,
    multiImageRequest: true,
    requestedCount: claimedRecords.length,
    returnedCount,
    fallbackUsed: false,
    durationMs: timings.generateMs,
  })

  for (let index = 0; index < usableCount; index += 1) {
    const record = claimedRecords[index]!
    const image = generated.images[index]!

    try {
      const persistStartedAt = Date.now()
      const imageUrl = await persistAndVerifyGeneratedImage(
        image.imageUrl,
        record.generationNo,
      )
      persistMs += Date.now() - persistStartedAt
      timings.persistMs = persistMs
      timings.totalMs = Date.now() - totalStartedAt

      await db
        .update(generationRecords)
        .set({
          provider: generated.provider,
          status: "success",
          imageUrl,
          expandResult:
            generationType === "image"
              ? null
              : (expanded as unknown as Record<string, unknown>),
          generateResult: buildSharedMultiImageGenerateResult(generated, {
            upstreamImageIndex: image.upstreamImageIndex,
            fallbackUsed: false,
            timings: { ...timings },
          }),
          ...(generationType === "image" ? { interactiveMap: null } : {}),
          errorMessage: null,
          completedAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(generationRecords.id, record.id))

      await syncFeedbackCaseAfterGenerationProcessed(record.id)
      if (generationType === "vocab_card") {
        await tryBuildGenerationInteractiveMap(record.id, record.generationNo)
      }
    } catch (error) {
      timings.totalMs = Date.now() - totalStartedAt
      await markGenerationRecordFailed(
        record,
        error,
        buildSharedMultiImageGenerateResult(generated, {
          upstreamImageIndex: image.upstreamImageIndex,
          fallbackUsed: false,
          fallbackReason: "persist_failed",
          timings: { ...timings },
        }),
      )
    }
  }

  const missingRecords = claimedRecords.slice(usableCount)
  if (missingRecords.length > 0) {
    const reason = `requested ${claimedRecords.length}, returned ${returnedCount}`

    if (requireSingleMultiImageRequest || isVocabularyCardMultiImageForceMode()) {
      const error = new Error(`上游返回图片数量不足：${reason}`)
      timings.totalMs = Date.now() - totalStartedAt
      console.warn("[generation] multi-image returned fewer images in force mode:", {
        variantGroupNo: input.variantGroupNo,
        upstream: generated.upstream,
        model: generated.model,
        requestId: generated.requestId,
        multiImageRequest: true,
        requestedCount: claimedRecords.length,
        returnedCount,
        fallbackUsed: false,
        fallbackReason: "insufficient_images",
      })

      await Promise.all(
        missingRecords.map((record) =>
          markGenerationRecordFailed(
            record,
            error,
            buildSharedMultiImageGenerateResult(generated, {
              fallbackUsed: false,
              fallbackReason: "insufficient_images",
              timings: { ...timings },
            }),
          ),
        ),
      )
    } else {
      console.warn("[generation] multi-image returned fewer images; fallback:", {
        variantGroupNo: input.variantGroupNo,
        upstream: generated.upstream,
        model: generated.model,
        requestId: generated.requestId,
        multiImageRequest: true,
        requestedCount: claimedRecords.length,
        returnedCount,
        fallbackUsed: true,
        fallbackReason: "insufficient_images",
      })
      await resetGenerationRecordsForFallback(missingRecords)
      await processGenerationRecordsIndividually(missingRecords, {
        fallbackReason: "insufficient_images",
      })
    }
  }

  return getGenerationRecordsByVariantGroupNo(input.variantGroupNo)
}

export async function listGenerationsByUser(
  userId: number,
  page = 1,
  pageSize = 20,
  generationType?: string,
) {
  await ensureDatabaseSchema()

  const pagination = normalizePagination({ page, pageSize })
  const generationTypeFilter = normalizeGenerationType(generationType)
  const shouldFilterType = generationType === "image" || generationType === "vocab_card"
  const where = and(
    eq(generationRecords.userId, userId),
    isNull(generationRecords.batchId),
    ...(shouldFilterType
      ? [eq(generationRecords.generationType, generationTypeFilter)]
      : []),
  )
  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        id: generationRecords.id,
        generationNo: generationRecords.generationNo,
        batchId: generationRecords.batchId,
        batchIndex: generationRecords.batchIndex,
        variantGroupNo: generationRecords.variantGroupNo,
        variantIndex: generationRecords.variantIndex,
        variantCount: generationRecords.variantCount,
        variantTotalCostCredits: generationRecords.variantTotalCostCredits,
        sourceGenerationId: generationRecords.sourceGenerationId,
        rootGenerationId: generationRecords.rootGenerationId,
        feedbackCaseId: generationRecords.feedbackCaseId,
        regenerationIndex: generationRecords.regenerationIndex,
        billingMode: generationRecords.billingMode,
        qualityStatus: generationRecords.qualityStatus,
        generationType: generationRecords.generationType,
        topic: generationRecords.topic,
        style: generationRecords.style,
        provider: generationRecords.provider,
        imageUrl: generationRecords.imageUrl,
        costCredits: generationRecords.costCredits,
        status: generationRecords.status,
        watermarkEnabled: generationRecords.watermarkEnabled,
        inputPayload: generationRecords.inputPayload,
        interactiveMap: generationRecords.interactiveMap,
        errorMessage: generationRecords.errorMessage,
        downloadFileName: generationRecords.downloadFileName,
        createdAt: generationRecords.createdAt,
        updatedAt: generationRecords.updatedAt,
      })
      .from(generationRecords)
      .where(where)
      .orderBy(desc(generationRecords.createdAt))
      .limit(pagination.pageSize)
      .offset(pagination.offset),
    db.select({ total: count() }).from(generationRecords).where(where),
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

export async function listGenerationVariantGroupsByUser(
  userId: number,
  page = 1,
  pageSize = 20,
  generationType?: string,
) {
  await ensureDatabaseSchema()
  const pagination = normalizePagination({ page, pageSize })
  const generationTypeFilter = normalizeGenerationType(generationType)
  const shouldFilterType = generationType === "image" || generationType === "vocab_card"

  const rows = await db
    .select({
      id: generationRecords.id,
      generationNo: generationRecords.generationNo,
      batchId: generationRecords.batchId,
      batchIndex: generationRecords.batchIndex,
      variantGroupNo: generationRecords.variantGroupNo,
      variantIndex: generationRecords.variantIndex,
      variantCount: generationRecords.variantCount,
      variantTotalCostCredits: generationRecords.variantTotalCostCredits,
      sourceGenerationId: generationRecords.sourceGenerationId,
      rootGenerationId: generationRecords.rootGenerationId,
      feedbackCaseId: generationRecords.feedbackCaseId,
      regenerationIndex: generationRecords.regenerationIndex,
      billingMode: generationRecords.billingMode,
      qualityStatus: generationRecords.qualityStatus,
      generationType: generationRecords.generationType,
      topic: generationRecords.topic,
      style: generationRecords.style,
      provider: generationRecords.provider,
      imageUrl: generationRecords.imageUrl,
      costCredits: generationRecords.costCredits,
      status: generationRecords.status,
      watermarkEnabled: generationRecords.watermarkEnabled,
      inputPayload: generationRecords.inputPayload,
      interactiveMap: generationRecords.interactiveMap,
      errorMessage: generationRecords.errorMessage,
      downloadFileName: generationRecords.downloadFileName,
      createdAt: generationRecords.createdAt,
      updatedAt: generationRecords.updatedAt,
    })
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.userId, userId),
        isNull(generationRecords.batchId),
        ...(shouldFilterType
          ? [eq(generationRecords.generationType, generationTypeFilter)]
          : []),
      ),
    )
    .orderBy(desc(generationRecords.createdAt))

  const groups = new Map<string, GenerationRecordPublicRow[]>()
  for (const row of rows) {
    const groupNo = getVariantGroupNo(row)
    const current = groups.get(groupNo)
    if (current) {
      current.push(row)
    } else {
      groups.set(groupNo, [row])
    }
  }

  const allGroups = Array.from(groups.values())
    .map((items) => serializeGenerationVariantGroup(items))
    .filter((group): group is NonNullable<typeof group> => Boolean(group))

  return {
    items: allGroups.slice(
      pagination.offset,
      pagination.offset + pagination.pageSize,
    ),
    pagination: buildPaginationMeta({
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: allGroups.length,
    }),
  }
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
  generationNo?: string
  groupNo?: string
  generationType?: string
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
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
  if (filters?.generationNo?.trim()) {
    conditions.push(
      eq(generationRecords.generationNo, filters.generationNo.trim()),
    )
  }
  if (filters?.groupNo?.trim()) {
    conditions.push(
      eq(generationRecords.variantGroupNo, filters.groupNo.trim()),
    )
  }
  if (filters?.generationType === "image" || filters?.generationType === "vocab_card") {
    conditions.push(
      eq(generationRecords.generationType, normalizeGenerationType(filters.generationType)),
    )
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        id: generationRecords.id,
        generationNo: generationRecords.generationNo,
        userId: generationRecords.userId,
        email: users.email,
        batchIndex: generationRecords.batchIndex,
        variantGroupNo: generationRecords.variantGroupNo,
        variantIndex: generationRecords.variantIndex,
        variantCount: generationRecords.variantCount,
        variantTotalCostCredits: generationRecords.variantTotalCostCredits,
        generationType: generationRecords.generationType,
        topic: generationRecords.topic,
        style: generationRecords.style,
        provider: generationRecords.provider,
        costCredits: generationRecords.costCredits,
        status: generationRecords.status,
        imageUrl: generationRecords.imageUrl,
        interactiveMap: generationRecords.interactiveMap,
        inputPayload: generationRecords.inputPayload,
        generateResult: generationRecords.generateResult,
        errorMessage: generationRecords.errorMessage,
        createdAt: generationRecords.createdAt,
      })
      .from(generationRecords)
      .innerJoin(users, eq(users.id, generationRecords.userId))
      .where(where)
      .orderBy(desc(generationRecords.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(generationRecords)
      .innerJoin(users, eq(users.id, generationRecords.userId))
      .where(where),
  ])

  return {
    items: rows.map((record) => ({
      ...record,
      promptSnapshot: asString(record.inputPayload?.prompt) ?? null,
      ...getGenerationResultSummary(record.generateResult),
      errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
    })),
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}
