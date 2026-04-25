import { requireUser } from "@/src/server/auth/session"
import { getGenerationBatchExport } from "@/src/server/services/generation-batch-export-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ batchNo: string; exportNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo, exportNo } = await context.params
    const exportRecord = await getGenerationBatchExport({
      batchNo,
      exportNo,
      userId: user.id,
    })

    if (!exportRecord) {
      return fail("导出任务不存在", 404)
    }

    return ok(
      { export: exportRecord },
      {
        headers: {
          "Cache-Control":
            exportRecord.status === "processing"
              ? "private, no-store"
              : "private, max-age=15",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
