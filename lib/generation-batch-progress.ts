import type {
  GenerationBatchItemPayload,
  GenerationBatchPayload,
  GenerationBatchStatus,
} from "@/types/generator"

export type GenerationBatchProgress = {
  status: GenerationBatchStatus
  totalCount: number
  queuedCount: number
  processingCount: number
  successCount: number
  failedCount: number
  terminalProgress: number
  progressValue: number
}

export function countGenerationBatchItems(items: GenerationBatchItemPayload[]) {
  return items.reduce(
    (acc, item) => {
      acc.totalCount += 1
      if (item.status === "queued") acc.queuedCount += 1
      else if (item.status === "processing") acc.processingCount += 1
      else if (item.status === "success") acc.successCount += 1
      else if (item.status === "failed") acc.failedCount += 1
      return acc
    },
    {
      totalCount: 0,
      queuedCount: 0,
      processingCount: 0,
      successCount: 0,
      failedCount: 0,
    },
  )
}

export function deriveGenerationBatchStatus(input: {
  totalCount: number
  queuedCount: number
  processingCount: number
  successCount: number
  failedCount: number
}): GenerationBatchStatus {
  if (input.totalCount <= 0) return "failed"
  if (input.successCount === input.totalCount) return "success"
  if (input.failedCount === input.totalCount) return "failed"
  if (input.queuedCount === input.totalCount) return "queued"
  if (input.queuedCount + input.processingCount > 0) return "processing"
  if (input.successCount > 0 && input.failedCount > 0) return "partial_success"
  return "failed"
}

export function getCompletedGenerationBatchItems(batch: GenerationBatchPayload) {
  return batch.items
    .filter((item) => item.status === "success" && item.generationNo)
    .sort((a, b) => a.batchIndex - b.batchIndex)
}

export function getGenerationBatchProgress(
  batch: GenerationBatchPayload,
): GenerationBatchProgress {
  const itemCounts = batch.items.length ? countGenerationBatchItems(batch.items) : null
  const totalCount = itemCounts
    ? Math.max(batch.totalCount, itemCounts.totalCount)
    : batch.totalCount
  const counts = itemCounts
    ? {
        ...itemCounts,
        totalCount,
      }
    : {
        totalCount,
        queuedCount: batch.queuedCount,
        processingCount: batch.processingCount,
        successCount: batch.successCount,
        failedCount: batch.failedCount,
      }
  const terminalProgress = counts.successCount + counts.failedCount
  const progressValue =
    counts.totalCount > 0
      ? Math.round((terminalProgress / counts.totalCount) * 100)
      : 0

  return {
    ...counts,
    status: itemCounts ? deriveGenerationBatchStatus(counts) : batch.status,
    terminalProgress,
    progressValue,
  }
}
