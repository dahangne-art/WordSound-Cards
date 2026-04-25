import { requireAdmin } from "@/src/server/auth/session"
import { getAdminGenerationBatchByNo } from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ batchNo: string }> },
) {
  try {
    await requireAdmin()
    const { batchNo } = await context.params
    const batch = await getAdminGenerationBatchByNo(batchNo)

    if (!batch) {
      return fail("批次不存在", 404)
    }

    return ok({ batch })
  } catch (error) {
    return errorToResponse(error)
  }
}
