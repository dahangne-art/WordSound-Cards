import "server-only"

import {
  listRecoverableGenerationBatches,
  processGenerationBatch,
  reconcileStaleBatchItems,
} from "@/src/server/services/generation-batch-service"
import {
  cleanupExpiredGenerationBatchExports,
  listProcessingBatchExports,
  processGenerationBatchExport,
} from "@/src/server/services/generation-batch-export-service"

export async function runGenerationBatchWorker() {
  const batches = await listRecoverableGenerationBatches(20)
  const exports = await listProcessingBatchExports(20)
  const result = {
    batchesChecked: batches.length,
    batchesProcessed: 0,
    exportsChecked: exports.length,
    exportsProcessed: 0,
    exportsExpired: 0,
    errors: [] as string[],
  }

  for (const batch of batches) {
    try {
      await reconcileStaleBatchItems(batch.id)
      if (batch.queuedCount > 0) {
        await processGenerationBatch(batch.id)
        result.batchesProcessed += 1
      }
    } catch (error) {
      result.errors.push(
        `${batch.batchNo}: ${error instanceof Error ? error.message : "批次恢复失败"}`,
      )
    }
  }

  for (const exportRow of exports) {
    try {
      await processGenerationBatchExport(exportRow.exportNo)
      result.exportsProcessed += 1
    } catch (error) {
      result.errors.push(
        `${exportRow.exportNo}: ${error instanceof Error ? error.message : "导出恢复失败"}`,
      )
    }
  }

  result.exportsExpired = await cleanupExpiredGenerationBatchExports()
  return result
}
