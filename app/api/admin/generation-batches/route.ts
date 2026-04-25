import { requireAdmin } from "@/src/server/auth/session"
import { listAdminGenerationBatches } from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const batches = await listAdminGenerationBatches({
      email: searchParams.get("email") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      batchNo: searchParams.get("batchNo") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ batches })
  } catch (error) {
    return errorToResponse(error)
  }
}
