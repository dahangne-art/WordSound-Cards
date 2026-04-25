import { after } from "next/server"

import { requireUser } from "@/src/server/auth/session"
import {
  createGenerationBatchExport,
  processGenerationBatchExport,
} from "@/src/server/services/generation-batch-export-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function POST(
  _request: Request,
  context: { params: Promise<{ batchNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo } = await context.params
    const { exportRecord, shouldProcess } = await createGenerationBatchExport({
      batchNo,
      user,
    })

    if (shouldProcess) {
      after(async () => {
        try {
          await processGenerationBatchExport(exportRecord.exportNo)
        } catch (error) {
          console.error("[api/generation-batches] export process failed:", {
            batchNo,
            exportNo: exportRecord.exportNo,
            error,
          })
        }
      })
    }

    return ok({ export: exportRecord })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "批次不存在") {
        return fail(error.message, 404)
      }
      if (error.message.includes("可导出")) {
        return fail(error.message, 400)
      }
    }

    return errorToResponse(error)
  }
}
