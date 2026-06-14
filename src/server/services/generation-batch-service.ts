import "server-only"

import { and, asc, count, desc, eq, inArray, like, lte, type SQL } from "drizzle-orm"

import {
  BATCH_MAX_TOPICS,
  BATCH_MAX_TOTAL_VARIANTS,
  BATCH_MIN_TOPICS,
  getBatchMaxTopicsForVariantCount,
  getGenerationCost,
  getGenerationVariantTotalCost,
  getGenerationVariantUnitCosts,
  isGenerationVariantCount,
  toGenerationVariantCount,
  type GenerationVariantCount,
} from "@/lib/packages"
import { DEFAULT_PROVIDER } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import {
  generationBatchExports,
  generationBatches,
  generationRecords,
  users,
} from "@/src/server/db/schema"
import {
  applyWalletChange,
  applyWalletRefundFromOriginalConsume,
  getWalletByUserId,
} from "@/src/server/services/wallet-service"
import { normalizeVipState } from "@/src/server/services/membership-service"
import {
  buildGenerationDownloadFileName,
  getSanitizedGenerationResultSummary,
  processGeneration,
  processGenerationVariantGroup,
} from "@/src/server/services/generation-service"
import { serializeUserGeneration } from "@/src/server/services/generation-response-serializers"
import {
  createGenerationBatchNo,
  createGenerationNo,
  createGenerationVariantGroupNo,
} from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso, toBeijingSqlDateTime } from "@/src/server/utils/time"
import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  type GenerationType,
  normalizeGenerationType,
  isImageAspectRatio,
  isImageProvider,
  type CardStyle,
  type GenerationBatchCreateItem,
  type GenerationBatchExportPayload,
  type GenerationBatchRetryMode,
  type GenerationBatchStatus,
  type GenerationVariantGroupStatus,
  type ImageAspectRatio,
  type ImageProvider,
  type StoredImageProvider,
} from "@/types/generator"

const BATCH_TOPIC_MAX_LENGTH = 2000
const DEFAULT_BATCH_PROCESSING_CONCURRENCY = 2
const STALE_PROCESSING_MINUTES = 20
const activeGenerationBatchIds = new Set<number>()

type BatchRow = typeof generationBatches.$inferSelect
type GenerationRow = typeof generationRecords.$inferSelect
type BatchExportRow = typeof generationBatchExports.$inferSelect

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function getInputPayload(input?: Record<string, unknown> | null) {
  return input && typeof input === "object" ? input : {}
}

function getSelectedVariants(batch: BatchRow) {
  const payload = getInputPayload(batch.inputPayload)
  const raw = payload.selectedVariants
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {} as Record<string, string>
  }

  return Object.fromEntries(
    Object.entries(raw)
      .map(([key, value]) => [key, asString(value)] as const)
      .filter((entry): entry is [string, string] => Boolean(entry[1])),
  )
}

function getBatchVariantCount(batch: BatchRow, items: GenerationRow[]) {
  const payloadCount = asNumber(getInputPayload(batch.inputPayload).variantCount)
  const recordCount = items.find((item) => item.variantCount > 1)?.variantCount
  const parsed = payloadCount ?? recordCount ?? 1
  return isGenerationVariantCount(parsed) ? parsed : 1
}

function getRecordVariantIndex(item: GenerationRow) {
  return (
    item.variantIndex ??
    asNumber(getInputPayload(item.inputPayload).variantIndex) ??
    1
  )
}

function getRecordVariantCount(item: GenerationRow) {
  return (
    item.variantCount ??
    asNumber(getInputPayload(item.inputPayload).variantCount) ??
    1
  )
}

function getRecordVariantGroupNo(item: GenerationRow, batchNo?: string) {
  return (
    item.variantGroupNo ||
    asString(getInputPayload(item.inputPayload).variantGroupNo) ||
    `${batchNo ?? "batch"}-${String(item.batchIndex ?? 1).padStart(2, "0")}`
  )
}

function getRecordVariantTotalCost(item: GenerationRow, groupItems: GenerationRow[]) {
  return (
    item.variantTotalCostCredits ??
    asNumber(getInputPayload(item.inputPayload).variantTotalCostCredits) ??
    groupItems.reduce((sum, record) => sum + record.costCredits, 0)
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

function buildBatchVariantRequestId(
  requestId: string,
  batchIndex: number,
  variantIndex: number,
) {
  return `${requestId}-${String(batchIndex).padStart(2, "0")}-${String(
    variantIndex,
  ).padStart(2, "0")}`
}

function assertBatchVariantLimit(
  itemCount: number,
  variantCount: GenerationVariantCount,
) {
  const maxTopics = getBatchMaxTopicsForVariantCount(variantCount)
  if (itemCount > maxTopics) {
    throw new Error(
      `当前选择 ${variantCount}x 候选图，一次最多支持 ${maxTopics} 个主题`,
    )
  }
  if (itemCount * variantCount > BATCH_MAX_TOTAL_VARIANTS) {
    throw new Error(
      `批量生成一次最多支持 ${BATCH_MAX_TOTAL_VARIANTS} 张候选图`,
    )
  }
}

function isTerminalBatchStatus(status: string) {
  return (
    status === "success" ||
    status === "failed" ||
    status === "partial_success" ||
    status === "cancelled"
  )
}

export function normalizeBatchTopics(input: string[]) {
  const topics = input
    .map((item) =>
      item
        .replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)

  const invalidIndex = topics.findIndex(
    (topic) => Array.from(topic).length > BATCH_TOPIC_MAX_LENGTH,
  )
  if (invalidIndex >= 0) {
    throw new Error(`第 ${invalidIndex + 1} 个主题过长，最多 ${BATCH_TOPIC_MAX_LENGTH} 个字符`)
  }

  if (topics.length < BATCH_MIN_TOPICS) {
    throw new Error("批量生成至少需要 2 个主题")
  }

  if (topics.length > BATCH_MAX_TOPICS) {
    throw new Error(`批量生成一次最多支持 ${BATCH_MAX_TOPICS} 个主题`)
  }

  return topics
}

export function normalizeBatchItems(input: {
  topics?: string[]
  items?: GenerationBatchCreateItem[]
  generationType?: GenerationType
  defaultStyle: CardStyle
  defaultProvider: ImageProvider
  defaultAspectRatio: ImageAspectRatio
}) {
  const generationType = normalizeGenerationType(input.generationType)
  const sourceItems =
    input.items?.length
      ? input.items.map((item) => ({
          topic: item.topic,
          prompt: item.prompt,
          generationType: item.generationType,
          style: item.style ?? input.defaultStyle,
          provider: item.provider ?? input.defaultProvider,
          aspectRatio: item.aspectRatio ?? input.defaultAspectRatio,
        }))
      : (input.topics ?? []).map((topic) => ({
          topic,
          prompt: undefined,
          generationType,
          style: input.defaultStyle,
          provider: input.defaultProvider,
          aspectRatio: input.defaultAspectRatio,
        }))

  const normalizedItems = sourceItems
    .map((item) => {
      const itemType = generationType
      const rawTopic = item.topic?.trim()
      const rawPrompt = item.prompt?.trim()
      const body = itemType === "image" ? (rawPrompt || rawTopic || "") : (rawTopic || "")
      const normalizedBody = body
        .replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "")
        .replace(/\s+/g, " ")
        .trim()

      return {
        topic:
          itemType === "image"
            ? Array.from(normalizedBody).slice(0, 120).join("")
            : normalizedBody,
        prompt: itemType === "image" ? normalizedBody : rawPrompt,
        generationType: itemType,
        style: item.style,
        provider: isImageProvider(item.provider) ? item.provider : input.defaultProvider,
        aspectRatio: isImageAspectRatio(item.aspectRatio)
          ? item.aspectRatio
          : input.defaultAspectRatio,
      }
    })
    .filter((item) => item.topic)

  const invalidIndex = normalizedItems.findIndex(
    (item) => Array.from(item.topic).length > BATCH_TOPIC_MAX_LENGTH,
  )
  if (invalidIndex >= 0) {
    throw new Error(`第 ${invalidIndex + 1} 个主题过长，最多 ${BATCH_TOPIC_MAX_LENGTH} 个字符`)
  }

  if (normalizedItems.length < BATCH_MIN_TOPICS) {
    throw new Error("批量生成至少需要 2 个主题")
  }

  if (normalizedItems.length > BATCH_MAX_TOPICS) {
    throw new Error(`批量生成一次最多支持 ${BATCH_MAX_TOPICS} 个主题`)
  }

  return normalizedItems
}

function formatBatchTitle(createdAt: string) {
  return `批量生成 ${createdAt.slice(0, 16)}`
}

function toBatchStatus(counts: {
  total: number
  queued: number
  processing: number
  success: number
  failed: number
}): GenerationBatchStatus {
  if (counts.total === 0) return "failed"
  if (counts.success === counts.total) return "success"
  if (counts.failed === counts.total) return "failed"
  if (counts.queued === counts.total) return "queued"
  if (counts.queued + counts.processing > 0) return "processing"
  if (counts.success > 0 && counts.failed > 0) return "partial_success"
  return "failed"
}

function countBatchItems(items: GenerationRow[]) {
  return items.reduce(
    (acc, item) => {
      acc.total += 1
      if (item.status === "queued") acc.queued += 1
      else if (item.status === "processing") acc.processing += 1
      else if (item.status === "success") acc.success += 1
      else if (item.status === "failed") acc.failed += 1
      return acc
    },
    {
      total: 0,
      queued: 0,
      processing: 0,
      success: 0,
      failed: 0,
    },
  )
}

function latestBatchUpdatedAt(batch: BatchRow, items: GenerationRow[]) {
  return items.reduce(
    (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
    batch.updatedAt,
  )
}

function serializeBatchExport(
  row: BatchExportRow,
  batchNo?: string,
  options?: {
    includeInternalId?: boolean
  },
): GenerationBatchExportPayload {
  return {
    ...(options?.includeInternalId ? { id: String(row.id) } : {}),
    exportNo: row.exportNo,
    batchNo,
    status: row.status as GenerationBatchExportPayload["status"],
    mode: row.exportMode,
    fileUrl: row.fileUrl,
    fileSize: row.fileSize,
    itemCount: row.itemCount,
    watermarkEnabled: Boolean(row.watermarkEnabled),
    watermarkVersion: row.watermarkVersion,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function serializeBatchItem(
  batch: BatchRow,
  item: GenerationRow,
  groupItems: GenerationRow[],
  options?: {
    includeInternalId?: boolean
    includeAttempts?: boolean
  },
) {
  const variantGroupNo = getRecordVariantGroupNo(item, batch.batchNo)
  const variantIndex = getRecordVariantIndex(item)
  const variantCount = getRecordVariantCount(item)

  return {
    ...(options?.includeInternalId ? { id: String(item.id) } : {}),
    ...serializeUserGeneration(item, {
      batchIndex: item.batchIndex ?? 0,
      variantGroupNo,
      variantIndex,
      variantCount,
      variantTotalCostCredits: getRecordVariantTotalCost(item, groupItems),
    }),
    batchIndex: item.batchIndex ?? 0,
    provider: item.provider as StoredImageProvider,
    status: item.status as "queued" | "processing" | "success" | "failed",
    variantGroupNo,
    variantIndex,
    variantCount,
    variantTotalCostCredits: getRecordVariantTotalCost(item, groupItems),
    ...(options?.includeAttempts
      ? getSanitizedGenerationResultSummary(item.generateResult)
      : {}),
  }
}

function getVariantGroupItems(
  batch: BatchRow,
  item: GenerationRow,
  items: GenerationRow[],
) {
  const variantGroupNo = getRecordVariantGroupNo(item, batch.batchNo)
  return items.filter(
    (candidate) =>
      getRecordVariantGroupNo(candidate, batch.batchNo) === variantGroupNo,
  )
}

function serializeBatchTopicGroups(
  batch: BatchRow,
  items: GenerationRow[],
  options?: {
    includeInternalId?: boolean
    includeAttempts?: boolean
  },
) {
  const selectedVariants = getSelectedVariants(batch)
  const groups = new Map<number, GenerationRow[]>()

  for (const item of items) {
    const batchIndex =
      item.batchIndex ??
      asNumber(getInputPayload(item.inputPayload).batchIndex) ??
      groups.size + 1
    const current = groups.get(batchIndex)
    if (current) {
      current.push(item)
    } else {
      groups.set(batchIndex, [item])
    }
  }

  return Array.from(groups.entries())
    .sort(([left], [right]) => left - right)
    .map(([batchIndex, groupItems]) => {
      const sortedItems = [...groupItems].sort(
        (left, right) =>
          getRecordVariantIndex(left) - getRecordVariantIndex(right),
      )
      const first = sortedItems[0]!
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
      const total = Math.max(getRecordVariantCount(first), sortedItems.length)
      const selectedGenerationNo = selectedVariants[String(batchIndex)] ?? null
      const successfulItems = sortedItems.filter(
        (item) => item.status === "success" && item.imageUrl,
      )
      const validSelected = selectedGenerationNo
        ? successfulItems.some((item) => item.generationNo === selectedGenerationNo)
        : false
      const fallbackSelected = successfulItems[0]?.generationNo ?? null
      const refundedCredits = sortedItems
        .filter((item) => item.status === "failed")
        .reduce((sum, item) => sum + item.costCredits, 0)
      const updatedAt = sortedItems.reduce(
        (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
        first.updatedAt,
      )
      const variantGroupNo = getRecordVariantGroupNo(first, batch.batchNo)

      return {
        ...(options?.includeInternalId ? { id: variantGroupNo } : {}),
        batchIndex,
        title: first.topic,
        generationType: normalizeGenerationType(first.generationType),
        topic: first.topic,
        style: first.style,
        provider: first.provider as StoredImageProvider,
        status: getVariantGroupStatus({
          ...counts,
          total,
        }),
        variantGroupNo,
        variantCount: total,
        selectedGenerationNo: validSelected ? selectedGenerationNo : fallbackSelected,
        successCount: counts.success,
        failedCount: counts.failed,
        processingCount: counts.processing,
        queuedCount: counts.queued,
        totalCostCredits: getRecordVariantTotalCost(first, sortedItems),
        refundedCredits,
        items: sortedItems.map((item) =>
          serializeBatchItem(batch, item, sortedItems, options),
        ),
        updatedAt,
      }
    })
}

function serializeBatch(
  batch: BatchRow,
  items: GenerationRow[],
  latestExport?: BatchExportRow | null,
  options?: {
    includeInternalId?: boolean
    includeAttempts?: boolean
  },
) {
  const liveCounts = items.length ? countBatchItems(items) : null
  const topicGroups = items.length
    ? serializeBatchTopicGroups(batch, items, options)
    : []
  const payload = getInputPayload(batch.inputPayload)
  const variantCount = getBatchVariantCount(batch, items)
  const topicCount =
    asNumber(payload.topicCount) ??
    (topicGroups.length > 0 ? topicGroups.length : batch.totalCount)
  const totalVariantCount =
    asNumber(payload.totalVariantCount) ??
    (items.length > 0 ? items.length : batch.totalCount)
  const availableTopicCount = topicGroups.filter(
    (group) => group.successCount > 0,
  ).length
  const unavailableTopicCount = topicGroups.filter(
    (group) => group.items.length > 0 && group.failedCount === group.items.length,
  ).length
  const selectedImageCount = topicGroups.filter((group) =>
    Boolean(group.selectedGenerationNo),
  ).length
  const totalCount = liveCounts
    ? Math.max(batch.totalCount, liveCounts.total)
    : batch.totalCount
  const status = liveCounts
    ? toBatchStatus({
        ...liveCounts,
        total: totalCount,
      })
    : (batch.status as GenerationBatchStatus)

  return {
    ...(options?.includeInternalId ? { id: String(batch.id) } : {}),
    batchNo: batch.batchNo,
    title: batch.title,
    generationType: normalizeGenerationType(batch.generationType),
    style: batch.style,
    provider: batch.provider,
    watermarkEnabled: Boolean(batch.watermarkEnabled),
    status,
    topicCount,
    variantCount,
    totalVariantCount,
    availableTopicCount,
    unavailableTopicCount,
    selectedImageCount,
    totalCount,
    queuedCount: liveCounts?.queued ?? batch.queuedCount,
    processingCount: liveCounts?.processing ?? batch.processingCount,
    successCount: liveCounts?.success ?? batch.successCount,
    failedCount: liveCounts?.failed ?? batch.failedCount,
    totalCostCredits: batch.totalCostCredits,
    refundedCredits: batch.refundedCredits,
    createdAt: batch.createdAt,
    updatedAt: items.length ? latestBatchUpdatedAt(batch, items) : batch.updatedAt,
    startedAt: batch.startedAt,
    completedAt: batch.completedAt,
    latestExport: latestExport
      ? serializeBatchExport(latestExport, batch.batchNo, {
          includeInternalId: options?.includeInternalId,
        })
      : null,
    items: items.map((item) =>
      serializeBatchItem(
        batch,
        item,
        getVariantGroupItems(batch, item, items),
        options,
      ),
    ),
    topicGroups,
  }
}

export function serializeGenerationBatchExport(
  row: BatchExportRow,
  batchNo?: string,
) {
  return serializeBatchExport(row, batchNo)
}

async function getBatchRows(batchId: number) {
  const [batch] = await db
    .select()
    .from(generationBatches)
    .where(eq(generationBatches.id, batchId))
    .limit(1)

  if (!batch) return null

  const items = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.batchId, batch.id))
    .orderBy(asc(generationRecords.batchIndex), asc(generationRecords.variantIndex))

  return { batch, items }
}

async function getLatestBatchExport(batchId: number) {
  const [row] = await db
    .select()
    .from(generationBatchExports)
    .where(eq(generationBatchExports.batchId, batchId))
    .orderBy(desc(generationBatchExports.createdAt))
    .limit(1)

  return row ?? null
}

export async function createGenerationBatch(input: {
  userId: number
  topics?: string[]
  items?: GenerationBatchCreateItem[]
  style: CardStyle
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
  requestId: string
  watermarkEnabled?: boolean
  variantCount?: GenerationVariantCount
  generationType?: GenerationType
}) {
  await ensureDatabaseSchema()

  const provider = input.provider ?? DEFAULT_PROVIDER
  const generationType = normalizeGenerationType(input.generationType)
  const normalizedProvider = isImageProvider(provider) ? provider : DEFAULT_PROVIDER
  const aspectRatio = isImageAspectRatio(input.aspectRatio)
    ? input.aspectRatio
    : DEFAULT_IMAGE_ASPECT_RATIO
  const items = normalizeBatchItems({
    topics: input.topics,
    items: input.items,
    defaultStyle: input.style,
    defaultProvider: normalizedProvider,
    defaultAspectRatio: aspectRatio,
    generationType,
  })
  const variantCount = toGenerationVariantCount(input.variantCount)
  assertBatchVariantLimit(items.length, variantCount)
  const totalCostCredits = items.reduce(
    (sum, item) => sum + getGenerationVariantTotalCost(item.provider, variantCount),
    0,
  )
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
  if (!user) {
    throw new Error("用户不存在")
  }
  const requestsWatermark = input.watermarkEnabled === true
  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })
  const watermarkEnabled = Boolean(requestsWatermark && user.watermarkLogoUrl)

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(generationBatches)
      .where(
        and(
          eq(generationBatches.userId, input.userId),
          eq(generationBatches.requestId, input.requestId),
        ),
      )
      .limit(1)

    if (existing) {
      return {
        batchId: existing.id,
        batchNo: existing.batchNo,
        shouldProcess: false,
      }
    }

    if (requestsWatermark && !membership.isVipActive) {
      throw new Error("开通 VIP 后可启用机构水印")
    }
    if (requestsWatermark && !user.watermarkLogoUrl) {
      throw new Error("请先到设置里上传机构 Logo")
    }

    const wallet = await getWalletByUserId(input.userId)
    if (wallet.availableCredits < totalCostCredits) {
      throw new Error(`余额不足，本次批量生成需要 ${totalCostCredits} credits`)
    }

    const now = nowIso()
    const batchNo = createGenerationBatchNo()

    await tx.insert(generationBatches).values({
      batchNo,
      requestId: input.requestId,
      userId: input.userId,
      title: formatBatchTitle(now),
      generationType,
      style: input.style,
      provider: normalizedProvider,
      watermarkEnabled: watermarkEnabled ? 1 : 0,
      totalCount: items.length * variantCount,
      queuedCount: items.length * variantCount,
      processingCount: 0,
      successCount: 0,
      failedCount: 0,
      totalCostCredits,
      refundedCredits: 0,
      status: "queued",
      inputPayload: {
        topics: items.map((item) => item.topic),
        items,
        generationType,
        style: input.style,
        provider: normalizedProvider,
        aspectRatio,
        watermarkEnabled,
        variantCount,
        topicCount: items.length,
        totalVariantCount: items.length * variantCount,
        selectedVariants: {},
      },
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    const [batch] = await tx
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.batchNo, batchNo))
      .limit(1)

    if (!batch) {
      throw new Error("批次创建失败")
    }

    for (const [index, batchItem] of items.entries()) {
      const batchIndex = index + 1
      const variantGroupNo = createGenerationVariantGroupNo()
      const variantTotalCostCredits = getGenerationVariantTotalCost(
        batchItem.provider,
        variantCount,
      )
      const unitCosts = getGenerationVariantUnitCosts(
        batchItem.provider,
        variantCount,
      )

      for (let variantOffset = 0; variantOffset < variantCount; variantOffset += 1) {
        const variantIndex = variantOffset + 1
        const generationNo = createGenerationNo()
        const itemRequestId = buildBatchVariantRequestId(
          input.requestId,
          batchIndex,
          variantIndex,
        )
        const costCredits =
          unitCosts[variantOffset] ?? getGenerationCost(batchItem.provider)

        if (itemRequestId.length > 64) {
          throw new Error("请求参数不合法")
        }

        await tx.insert(generationRecords).values({
          generationNo,
          requestId: itemRequestId,
          userId: input.userId,
          batchId: batch.id,
          batchIndex,
          variantGroupNo,
          variantIndex,
          variantCount,
          variantTotalCostCredits,
          sourceGenerationId: null,
          rootGenerationId: null,
          feedbackCaseId: null,
          regenerationIndex: 0,
          billingMode: "normal",
          qualityStatus: "normal",
          generationType,
          topic: batchItem.topic,
          style: batchItem.style,
          provider: batchItem.provider,
          costCredits,
          status: "queued",
          imageUrl: null,
          watermarkEnabled: watermarkEnabled ? 1 : 0,
          watermarkedImageUrl: null,
          watermarkRenderVersion: null,
          watermarkRenderedAt: null,
          inputPayload: {
            topic: batchItem.topic,
            prompt: batchItem.prompt ?? batchItem.topic,
            generationType,
            style: batchItem.style,
            provider: batchItem.provider,
            aspectRatio: batchItem.aspectRatio,
            batchNo,
            batchIndex,
            watermarkEnabled,
            variantGroupNo,
            variantIndex,
            variantCount,
            variantTotalCostCredits,
          },
          expandResult: null,
          generateResult: null,
          errorMessage: null,
          downloadFileName: buildGenerationDownloadFileName({
            topic: batchItem.topic,
            generationType,
            provider: batchItem.provider,
            createdAt: now,
            batchIndex:
              variantCount > 1
                ? Number(`${batchIndex}${String(variantIndex).padStart(2, "0")}`)
                : batchIndex,
          }),
          queuedAt: now,
          startedAt: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        })

        const [item] = await tx
          .select()
          .from(generationRecords)
          .where(eq(generationRecords.generationNo, generationNo))
          .limit(1)

        if (!item) {
          throw new Error("批量生成任务创建失败")
        }

        await applyWalletChange(tx, {
          userId: input.userId,
          changeType: "generation_consume",
          direction: "out",
          credits: costCredits,
          relatedGenerationId: item.id,
        remark:
            generationType === "image"
              ? variantCount > 1
                ? `批量图片 ${batchNo} 第 ${batchIndex} 个提示词候选 ${variantIndex}/${variantCount}：${batchItem.topic}`
                : `批量图片 ${batchNo} 第 ${batchIndex} 张：${batchItem.topic}`
              : variantCount > 1
                ? `批量生成 ${batchNo} 第 ${batchIndex} 个主题候选 ${variantIndex}/${variantCount}：${batchItem.topic}`
                : `批量生成 ${batchNo} 第 ${batchIndex} 张：${batchItem.topic}`,
        })
      }
    }

    return {
      batchId: batch.id,
      batchNo,
      shouldProcess: true,
    }
  })

  const batchResult = await getGenerationBatchByNo(result.batchNo, input.userId, {
    reconcileStale: false,
  })
  if (!batchResult) {
    throw new Error("批次读取失败")
  }

  return {
    batch: batchResult.batch,
    batchId: result.batchId,
    shouldProcess: result.shouldProcess,
  }
}

export async function refreshGenerationBatchStats(batchId: number) {
  await ensureDatabaseSchema()

  const rows = await getBatchRows(batchId)
  if (!rows) return null

  const counts = countBatchItems(rows.items)

  const status = toBatchStatus(counts)
  const terminal =
    status === "success" || status === "failed" || status === "partial_success"
  const now = nowIso()
  const refundedCredits = rows.items
    .filter((item) => item.status === "failed")
    .reduce((sum, item) => sum + item.costCredits, 0)

  await db
    .update(generationBatches)
    .set({
      queuedCount: counts.queued,
      processingCount: counts.processing,
      successCount: counts.success,
      failedCount: counts.failed,
      refundedCredits,
      status,
      completedAt: terminal ? rows.batch.completedAt ?? now : rows.batch.completedAt,
      updatedAt: now,
    })
    .where(eq(generationBatches.id, batchId))

  return getBatchRows(batchId)
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
) {
  const queue = [...items]
  const runners = Array.from(
    { length: Math.max(1, Math.min(concurrency, items.length || 1)) },
    async () => {
      while (queue.length > 0) {
        const item = queue.shift()
        if (!item) continue
        await worker(item)
      }
    },
  )

  await Promise.all(runners)
}

function getBatchProcessingConcurrency(itemCount: number, override?: number) {
  const parsed = Number.parseInt(process.env.BATCH_PROCESSING_CONCURRENCY ?? "", 10)
  const configured = Number.isFinite(parsed) && parsed > 0 ? parsed : null
  const concurrency = override ?? configured ?? DEFAULT_BATCH_PROCESSING_CONCURRENCY

  return Math.max(1, Math.min(concurrency, itemCount || 1, BATCH_MAX_TOPICS))
}

function getBatchGroupProcessingConcurrency(
  groupCount: number,
  variantCount: GenerationVariantCount,
  override?: number,
) {
  const concurrency = getBatchProcessingConcurrency(groupCount, override)
  if (!override && variantCount >= 3) {
    return Math.max(1, Math.min(concurrency, 1))
  }

  return concurrency
}

function groupBatchGenerationRecords(items: GenerationRow[], batchNo: string) {
  const groups = new Map<
    string,
    {
      variantGroupNo: string | null
      items: GenerationRow[]
    }
  >()

  for (const item of items) {
    const fallbackKey = `${batchNo}-${String(item.batchIndex ?? item.id).padStart(2, "0")}`
    const key = item.variantGroupNo ?? fallbackKey
    const current = groups.get(key)
    if (current) {
      current.items.push(item)
    } else {
      groups.set(key, {
        variantGroupNo: item.variantGroupNo,
        items: [item],
      })
    }
  }

  return Array.from(groups.values()).map((group) => ({
    ...group,
    items: [...group.items].sort(
      (left, right) => getRecordVariantIndex(left) - getRecordVariantIndex(right),
    ),
  }))
}

async function processGenerationRecordsInBatchGroup(items: GenerationRow[]) {
  for (const item of items) {
    try {
      await processGeneration(item.id)
    } catch (error) {
      console.error("[generation-batch] legacy item failed:", {
        generationNo: item.generationNo,
        error,
      })
    }
  }
}

export async function processGenerationBatch(
  batchId: number,
  options?: {
    concurrency?: number
  },
) {
  await ensureDatabaseSchema()

  if (activeGenerationBatchIds.has(batchId)) {
    return refreshGenerationBatchStats(batchId)
  }

  activeGenerationBatchIds.add(batchId)
  const now = nowIso()

  try {
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, batchId))
      .limit(1)

    if (!batch) {
      throw new Error("批次不存在")
    }

    await db
      .update(generationBatches)
      .set({
        status: "processing",
        startedAt: batch.startedAt ?? now,
        updatedAt: now,
      })
      .where(eq(generationBatches.id, batchId))

    const items = await db
      .select()
      .from(generationRecords)
      .where(
        and(
          eq(generationRecords.batchId, batchId),
          eq(generationRecords.status, "queued"),
        ),
      )
      .orderBy(asc(generationRecords.batchIndex), asc(generationRecords.variantIndex))

    const groups = groupBatchGenerationRecords(items, batch.batchNo)
    const variantCount = getBatchVariantCount(batch, items)

    await runWithConcurrency(
      groups,
      getBatchGroupProcessingConcurrency(
        groups.length,
        variantCount,
        options?.concurrency,
      ),
      async (group) => {
        try {
          if (group.variantGroupNo) {
            await processGenerationVariantGroup({
              variantGroupNo: group.variantGroupNo,
            })
          } else {
            await processGenerationRecordsInBatchGroup(group.items)
          }
        } catch (error) {
          console.error("[generation-batch] group failed:", {
            batchId,
            variantGroupNo: group.variantGroupNo,
            generationNos: group.items.map((item) => item.generationNo),
            error,
          })
        } finally {
          await refreshGenerationBatchStats(batchId)
        }
      },
    )

    return refreshGenerationBatchStats(batchId)
  } finally {
    activeGenerationBatchIds.delete(batchId)
  }
}

function minutesAgo(minutes: number) {
  return toBeijingSqlDateTime(new Date(Date.now() - minutes * 60 * 1000))
}

export async function reconcileStaleBatchItems(batchId: number) {
  await ensureDatabaseSchema()

  const cutoff = minutesAgo(STALE_PROCESSING_MINUTES)
  const staleItems = await db
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.batchId, batchId),
        eq(generationRecords.status, "processing"),
        lte(generationRecords.startedAt, cutoff),
      ),
    )

  if (!staleItems.length) {
    return getBatchRows(batchId)
  }

  for (const item of staleItems) {
    await db.transaction(async (tx) => {
      const [lockedItem] = await tx
        .select()
        .from(generationRecords)
        .where(
          and(
            eq(generationRecords.id, item.id),
            eq(generationRecords.status, "processing"),
            lte(generationRecords.startedAt, cutoff),
          ),
        )
        .limit(1)
        .for("update")

      if (!lockedItem) return

      const now = nowIso()
      await tx
        .update(generationRecords)
        .set({
          status: "failed",
          errorMessage: "生成超时，请重新生成",
          completedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(generationRecords.id, item.id),
            eq(generationRecords.status, "processing"),
          ),
        )

      await applyWalletRefundFromOriginalConsume(tx, {
        userId: lockedItem.userId,
        changeType: "generation_refund",
        credits: lockedItem.costCredits,
        relatedGenerationId: lockedItem.id,
        remark: `生成超时退回：${lockedItem.topic}`,
      })
    })
  }

  return refreshGenerationBatchStats(batchId)
}

export async function getGenerationBatchByNo(
  batchNo: string,
  userId: number,
  options?: {
    reconcileStale?: boolean
  },
) {
  await ensureDatabaseSchema()

  const [batch] = await db
    .select()
    .from(generationBatches)
    .where(and(eq(generationBatches.batchNo, batchNo), eq(generationBatches.userId, userId)))
    .limit(1)

  if (!batch) return null

  if (options?.reconcileStale !== false) {
    await reconcileStaleBatchItems(batch.id)
  }

  const rows = await getBatchRows(batch.id)
  if (!rows) return null

  const latestExport = await getLatestBatchExport(rows.batch.id)
  return {
    batch: serializeBatch(rows.batch, rows.items, latestExport),
    batchId: batch.id,
  }
}

export async function updateGenerationBatchSelectedVariant(input: {
  batchNo: string
  userId: number
  batchIndex: number
  generationNo: string
}) {
  await ensureDatabaseSchema()

  const result = await db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(generationBatches)
      .where(
        and(
          eq(generationBatches.batchNo, input.batchNo),
          eq(generationBatches.userId, input.userId),
        ),
      )
      .limit(1)
      .for("update")

    if (!batch) {
      throw new Error("批次不存在")
    }

    const [record] = await tx
      .select()
      .from(generationRecords)
      .where(
        and(
          eq(generationRecords.batchId, batch.id),
          eq(generationRecords.batchIndex, input.batchIndex),
          eq(generationRecords.generationNo, input.generationNo),
        ),
      )
      .limit(1)

    if (!record) {
      throw new Error("候选图不存在")
    }
    if (record.status !== "success" || !record.imageUrl) {
      throw new Error("只能选择已完成的候选图")
    }

    const payload = getInputPayload(batch.inputPayload)
    const selectedVariants = {
      ...getSelectedVariants(batch),
      [String(input.batchIndex)]: input.generationNo,
    }
    const now = nowIso()

    await tx
      .update(generationBatches)
      .set({
        inputPayload: {
          ...payload,
          selectedVariants,
        },
        updatedAt: now,
      })
      .where(eq(generationBatches.id, batch.id))

    return batch.id
  })

  const batchResult = await getGenerationBatchByNo(input.batchNo, input.userId, {
    reconcileStale: false,
  })
  if (!batchResult) {
    throw new Error("批次读取失败")
  }

  return batchResult.batch
}

export async function listGenerationBatchesByUser(input: {
  userId: number
  page?: number
  pageSize?: number
  generationType?: string
}) {
  await ensureDatabaseSchema()

  const { page, pageSize, offset } = normalizePagination({
    page: input.page,
    pageSize: input.pageSize,
    maxPageSize: 50,
  })
  const shouldFilterType =
    input.generationType === "image" || input.generationType === "vocab_card"
  const where = and(
    eq(generationBatches.userId, input.userId),
    ...(shouldFilterType
      ? [
          eq(
            generationBatches.generationType,
            normalizeGenerationType(input.generationType),
          ),
        ]
      : []),
  )

  const [batches, [totalRow]] = await Promise.all([
    db
      .select()
      .from(generationBatches)
      .where(where)
      .orderBy(desc(generationBatches.createdAt))
      .limit(pageSize)
      .offset(offset),
    db.select({ total: count() }).from(generationBatches).where(where),
  ])

  const items = await Promise.all(
    batches.map(async (batch) => {
      const [rows, latestExport] = await Promise.all([
        getBatchRows(batch.id),
        getLatestBatchExport(batch.id),
      ])
      return serializeBatch(batch, rows?.items ?? [], latestExport)
    }),
  )

  return {
    items,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function retryFailedGenerationBatchItems(input: {
  batchNo: string
  userId: number
  mode?: GenerationBatchRetryMode
}) {
  await ensureDatabaseSchema()
  const mode =
    input.mode === "retry_unavailable_topics" ||
    input.mode === "unavailable_topics"
      ? "unavailable_topics"
      : "failed_variants"

  const result = await db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(generationBatches)
      .where(
        and(
          eq(generationBatches.batchNo, input.batchNo),
          eq(generationBatches.userId, input.userId),
        ),
      )
      .limit(1)
      .for("update")

    if (!batch) {
      throw new Error("批次不存在")
    }

    const retryCandidateItems = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.batchId, batch.id))
      .orderBy(asc(generationRecords.batchIndex), asc(generationRecords.variantIndex))

    const failedItems =
      mode === "unavailable_topics"
        ? Array.from(
            retryCandidateItems
              .reduce((groups, item) => {
                const batchIndex = item.batchIndex ?? 0
                const current = groups.get(batchIndex)
                if (current) current.push(item)
                else groups.set(batchIndex, [item])
                return groups
              }, new Map<number, GenerationRow[]>())
              .values(),
          )
            .filter(
              (groupItems) =>
                groupItems.length > 0 &&
                groupItems.every((item) => item.status === "failed"),
            )
            .flat()
        : retryCandidateItems.filter((item) => item.status === "failed")

    if (!failedItems.length) {
      return {
        batchId: batch.id,
        shouldProcess: retryCandidateItems.some((item) => item.status === "queued"),
      }
    }

    const now = nowIso()
    for (const item of failedItems) {
      await applyWalletChange(tx, {
        userId: input.userId,
        changeType: "generation_consume",
        direction: "out",
        credits: item.costCredits,
        relatedGenerationId: item.id,
        remark:
          item.variantCount && item.variantCount > 1
            ? `批量重试 ${batch.batchNo} 第 ${
                item.batchIndex ?? "-"
              } 个主题候选 ${item.variantIndex ?? "-"}/${
                item.variantCount
              }：${item.topic}`
            : `批量重试 ${batch.batchNo} 第 ${item.batchIndex ?? "-"} 张：${item.topic}`,
      })

      await tx
        .update(generationRecords)
        .set({
          status: "queued",
          imageUrl: null,
          watermarkedImageUrl: null,
          watermarkRenderVersion: null,
          watermarkRenderedAt: null,
          interactiveMap: null,
          errorMessage: null,
          queuedAt: now,
          startedAt: null,
          completedAt: null,
          updatedAt: now,
        })
        .where(eq(generationRecords.id, item.id))
    }

    await tx
      .update(generationBatches)
      .set({
        status: "processing",
        completedAt: null,
        updatedAt: now,
      })
      .where(eq(generationBatches.id, batch.id))

    return {
      batchId: batch.id,
      shouldProcess: true,
    }
  })

  await refreshGenerationBatchStats(result.batchId)
  const batchResult = await getGenerationBatchByNo(input.batchNo, input.userId, {
    reconcileStale: false,
  })
  if (!batchResult) {
    throw new Error("批次读取失败")
  }

  return {
    batch: batchResult.batch,
    batchId: result.batchId,
    shouldProcess: result.shouldProcess,
  }
}

export async function listRecoverableGenerationBatches(limit = 20) {
  await ensureDatabaseSchema()

  return db
    .select()
    .from(generationBatches)
    .where(inArray(generationBatches.status, ["queued", "processing"]))
    .orderBy(asc(generationBatches.updatedAt))
    .limit(limit)
}

export async function listAdminGenerationBatches(filters?: {
  email?: string
  status?: string
  batchNo?: string
  generationType?: string
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
    maxPageSize: 50,
  })
  const conditions: SQL[] = []

  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.status?.trim()) {
    conditions.push(eq(generationBatches.status, filters.status.trim()))
  }
  if (filters?.batchNo?.trim()) {
    conditions.push(eq(generationBatches.batchNo, filters.batchNo.trim()))
  }
  if (filters?.generationType === "image" || filters?.generationType === "vocab_card") {
    conditions.push(
      eq(generationBatches.generationType, normalizeGenerationType(filters.generationType)),
    )
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        batch: generationBatches,
        email: users.email,
      })
      .from(generationBatches)
      .innerJoin(users, eq(users.id, generationBatches.userId))
      .where(where)
      .orderBy(desc(generationBatches.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(generationBatches)
      .innerJoin(users, eq(users.id, generationBatches.userId))
      .where(where),
  ])

  const items = await Promise.all(
    rows.map(async (row) => {
      const [rows, latestExport] = await Promise.all([
        getBatchRows(row.batch.id),
        getLatestBatchExport(row.batch.id),
      ])
      return {
        ...serializeBatch(row.batch, rows?.items ?? [], latestExport, {
          includeInternalId: true,
        }),
        userId: String(row.batch.userId),
        email: row.email,
      }
    }),
  )

  return {
    items,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function getAdminGenerationBatchByNo(batchNo: string) {
  await ensureDatabaseSchema()

  const [row] = await db
    .select({
      batch: generationBatches,
      email: users.email,
    })
    .from(generationBatches)
    .innerJoin(users, eq(users.id, generationBatches.userId))
    .where(eq(generationBatches.batchNo, batchNo))
    .limit(1)

  if (!row) return null

  if (!isTerminalBatchStatus(row.batch.status)) {
    await reconcileStaleBatchItems(row.batch.id)
  }

  const rows = await getBatchRows(row.batch.id)
  if (!rows) return null

  const latestExport = await getLatestBatchExport(row.batch.id)
  return {
    ...serializeBatch(rows.batch, rows.items, latestExport, {
      includeInternalId: true,
      includeAttempts: true,
    }),
    userId: String(row.batch.userId),
    email: row.email,
  }
}
