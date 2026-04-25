import { after } from "next/server"

import { requireUser } from "@/src/server/auth/session"
import {
  getGenerationBatchByNo,
  processGenerationBatch,
} from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

function isTerminalStatus(status: string) {
  return (
    status === "success" ||
    status === "failed" ||
    status === "partial_success" ||
    status === "cancelled"
  )
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ batchNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo } = await context.params
    const batch = await getGenerationBatchByNo(batchNo, user.id)

    if (!batch) {
      return fail("批次不存在", 404)
    }

    if (!isTerminalStatus(batch.status) && batch.queuedCount > 0) {
      after(async () => {
        try {
          await processGenerationBatch(Number(batch.id))
        } catch (error) {
          console.error("[api/generation-batches] recovery process failed:", {
            batchNo: batch.batchNo,
            error,
          })
        }
      })
    }

    return ok(
      { batch },
      {
        headers: {
          "Cache-Control": isTerminalStatus(batch.status)
            ? "private, max-age=30"
            : "private, no-store",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
