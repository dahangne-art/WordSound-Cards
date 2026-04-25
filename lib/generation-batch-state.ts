import type { GenerationBatchPayload } from "@/types/generator"

function clientNow() {
  return new Date().toISOString().slice(0, 23).replace("T", " ")
}

export function queueFailedBatchItemsOptimistically(
  batch: GenerationBatchPayload,
): GenerationBatchPayload {
  const failedItems = batch.items.filter((item) => item.status === "failed")
  if (!failedItems.length) return batch

  const now = clientNow()
  const retryCost = failedItems.reduce((sum, item) => sum + item.cost, 0)

  return {
    ...batch,
    status: "processing",
    queuedCount: batch.queuedCount + failedItems.length,
    failedCount: Math.max(0, batch.failedCount - failedItems.length),
    refundedCredits: Math.max(0, batch.refundedCredits - retryCost),
    completedAt: null,
    updatedAt: now,
    items: batch.items.map((item) =>
      item.status === "failed"
        ? {
            ...item,
            status: "queued",
            errorMessage: null,
            updatedAt: now,
          }
        : item,
    ),
  }
}
