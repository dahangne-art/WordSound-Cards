import "server-only"

import { and, asc, desc, eq, inArray, like, lte, type SQL } from "drizzle-orm"

import { getGenerationCost } from "@/lib/packages"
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
  getWalletByUserId,
} from "@/src/server/services/wallet-service"
import { normalizeVipState } from "@/src/server/services/membership-service"
import {
  buildGenerationDownloadFileName,
  getSanitizedGenerationResultSummary,
  processGeneration,
  serializeGenerationRecord,
} from "@/src/server/services/generation-service"
import { createGenerationBatchNo, createGenerationNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  isImageAspectRatio,
  isImageProvider,
  type CardStyle,
  type GenerationBatchCreateItem,
  type GenerationBatchExportPayload,
  type GenerationBatchStatus,
  type ImageAspectRatio,
  type ImageProvider,
} from "@/types/generator"

const BATCH_MAX_TOPICS = 20
const BATCH_MIN_TOPICS = 2
const BATCH_TOPIC_MAX_LENGTH = 120
const DEFAULT_BATCH_PROCESSING_CONCURRENCY = 2
const STALE_PROCESSING_MINUTES = 20
const activeGenerationBatchIds = new Set<number>()

type BatchRow = typeof generationBatches.$inferSelect
type GenerationRow = typeof generationRecords.$inferSelect
type BatchExportRow = typeof generationBatchExports.$inferSelect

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
  defaultStyle: CardStyle
  defaultProvider: ImageProvider
  defaultAspectRatio: ImageAspectRatio
}) {
  const sourceItems =
    input.items?.length
      ? input.items.map((item) => ({
          topic: item.topic,
          style: item.style ?? input.defaultStyle,
          provider: item.provider ?? input.defaultProvider,
          aspectRatio: item.aspectRatio ?? input.defaultAspectRatio,
        }))
      : (input.topics ?? []).map((topic) => ({
          topic,
          style: input.defaultStyle,
          provider: input.defaultProvider,
          aspectRatio: input.defaultAspectRatio,
        }))

  const normalizedItems = sourceItems
    .map((item) => ({
      topic: item.topic
        .replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "")
        .replace(/\s+/g, " ")
        .trim(),
      style: item.style,
      provider: isImageProvider(item.provider) ? item.provider : input.defaultProvider,
      aspectRatio: isImageAspectRatio(item.aspectRatio)
        ? item.aspectRatio
        : input.defaultAspectRatio,
    }))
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
): GenerationBatchExportPayload {
  return {
    id: String(row.id),
    exportNo: row.exportNo,
    batchNo,
    status: row.status as GenerationBatchExportPayload["status"],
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

function serializeBatch(
  batch: BatchRow,
  items: GenerationRow[],
  latestExport?: BatchExportRow | null,
  options?: {
    includeAttempts?: boolean
  },
) {
  const liveCounts = items.length ? countBatchItems(items) : null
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
    id: String(batch.id),
    batchNo: batch.batchNo,
    title: batch.title,
    style: batch.style,
    provider: batch.provider,
    watermarkEnabled: Boolean(batch.watermarkEnabled),
    status,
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
    latestExport: latestExport ? serializeBatchExport(latestExport, batch.batchNo) : null,
    items: items.map((item) => ({
      ...serializeGenerationRecord(item),
      ...(options?.includeAttempts
        ? getSanitizedGenerationResultSummary(item.generateResult)
        : {}),
      generationNo: item.generationNo,
      batchIndex: item.batchIndex ?? 0,
    })),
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
    .orderBy(asc(generationRecords.batchIndex))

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
}) {
  await ensureDatabaseSchema()

  const provider = input.provider ?? DEFAULT_PROVIDER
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
  })
  const totalCostCredits = items.reduce(
    (sum, item) => sum + getGenerationCost(item.provider),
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
      style: input.style,
      provider: normalizedProvider,
      watermarkEnabled: watermarkEnabled ? 1 : 0,
      totalCount: items.length,
      queuedCount: items.length,
      processingCount: 0,
      successCount: 0,
      failedCount: 0,
      totalCostCredits,
      refundedCredits: 0,
      status: "queued",
      inputPayload: {
        topics: items.map((item) => item.topic),
        items,
        style: input.style,
        provider: normalizedProvider,
        aspectRatio,
        watermarkEnabled,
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
      const generationNo = createGenerationNo()
      const itemRequestId = `${input.requestId}-${String(batchIndex).padStart(2, "0")}`
      const costCredits = getGenerationCost(batchItem.provider)

      await tx.insert(generationRecords).values({
        generationNo,
        requestId: itemRequestId,
        userId: input.userId,
        batchId: batch.id,
        batchIndex,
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
          style: batchItem.style,
          provider: batchItem.provider,
          aspectRatio: batchItem.aspectRatio,
          batchNo,
          batchIndex,
          watermarkEnabled,
        },
        expandResult: null,
        generateResult: null,
        errorMessage: null,
        downloadFileName: buildGenerationDownloadFileName({
          topic: batchItem.topic,
          provider: batchItem.provider,
          createdAt: now,
          batchIndex,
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
        remark: `批量生成 ${batchNo} 第 ${batchIndex} 张：${batchItem.topic}`,
      })
    }

    return {
      batchNo,
      shouldProcess: true,
    }
  })

  const batch = await getGenerationBatchByNo(result.batchNo, input.userId, {
    reconcileStale: false,
  })
  if (!batch) {
    throw new Error("批次读取失败")
  }

  return {
    batch,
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
      .orderBy(asc(generationRecords.batchIndex))

    await runWithConcurrency(
      items,
      getBatchProcessingConcurrency(items.length, options?.concurrency),
      async (item) => {
        try {
          await processGeneration(item.id)
        } catch (error) {
          console.error("[generation-batch] item failed:", {
            batchId,
            generationNo: item.generationNo,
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
  return new Date(Date.now() - minutes * 60 * 1000)
    .toISOString()
    .slice(0, 23)
    .replace("T", " ")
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

      await applyWalletChange(tx, {
        userId: item.userId,
        changeType: "generation_refund",
        direction: "in",
        credits: item.costCredits,
        relatedGenerationId: item.id,
        remark: `生成超时退回：${item.topic}`,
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
  return serializeBatch(rows.batch, rows.items, latestExport)
}

export async function listGenerationBatchesByUser(input: {
  userId: number
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const page = Math.max(input.page ?? 1, 1)
  const pageSize = Math.min(Math.max(input.pageSize ?? 20, 1), 50)
  const offset = (page - 1) * pageSize

  const batches = await db
    .select()
    .from(generationBatches)
    .where(eq(generationBatches.userId, input.userId))
    .orderBy(desc(generationBatches.createdAt))
    .limit(pageSize)
    .offset(offset)

  return Promise.all(
    batches.map(async (batch) => {
      const latestExport = await getLatestBatchExport(batch.id)
      return serializeBatch(batch, [], latestExport)
    }),
  )
}

export async function retryFailedGenerationBatchItems(input: {
  batchNo: string
  userId: number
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

    const retryCandidateItems = await tx
      .select()
      .from(generationRecords)
      .where(
        and(
          eq(generationRecords.batchId, batch.id),
          inArray(generationRecords.status, ["failed", "queued", "processing"]),
        ),
      )
      .orderBy(asc(generationRecords.batchIndex))

    const failedItems = retryCandidateItems.filter(
      (item) => item.status === "failed",
    )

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
        remark: `批量重试 ${batch.batchNo} 第 ${item.batchIndex ?? "-"} 张：${item.topic}`,
      })

      await tx
        .update(generationRecords)
        .set({
          status: "queued",
          imageUrl: null,
          watermarkedImageUrl: null,
          watermarkRenderVersion: null,
          watermarkRenderedAt: null,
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
  const batch = await getGenerationBatchByNo(input.batchNo, input.userId, {
    reconcileStale: false,
  })
  if (!batch) {
    throw new Error("批次读取失败")
  }

  return {
    batch,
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
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const page = Math.max(filters?.page ?? 1, 1)
  const pageSize = Math.min(Math.max(filters?.pageSize ?? 20, 1), 50)
  const offset = (page - 1) * pageSize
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

  const rows = await db
    .select({
      batch: generationBatches,
      email: users.email,
    })
    .from(generationBatches)
    .innerJoin(users, eq(users.id, generationBatches.userId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(generationBatches.createdAt))
    .limit(pageSize)
    .offset(offset)

  return Promise.all(
    rows.map(async (row) => {
      const latestExport = await getLatestBatchExport(row.batch.id)
      return {
        ...serializeBatch(row.batch, [], latestExport),
        userId: String(row.batch.userId),
        email: row.email,
      }
    }),
  )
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
      includeAttempts: true,
    }),
    userId: String(row.batch.userId),
    email: row.email,
  }
}
