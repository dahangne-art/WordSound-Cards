import { requireAdmin } from "@/src/server/auth/session"
import { listAdminGenerationBatches } from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams, {
      maxPageSize: 50,
    })
    const result = await listAdminGenerationBatches({
      email: searchParams.get("email") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      batchNo: searchParams.get("batchNo") ?? undefined,
      generationType:
        searchParams.get("generationType") ?? searchParams.get("type") ?? undefined,
      page,
      pageSize,
    })

    return ok({ batches: result.items, pagination: result.pagination })
  } catch (error) {
    return errorToResponse(error)
  }
}
