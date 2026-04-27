import { requireAdmin } from "@/src/server/auth/session"
import { listAdminRedemptionRecords } from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminRedemptionRecords({
      code: searchParams.get("code") ?? undefined,
      userEmail: searchParams.get("userEmail") ?? undefined,
      page,
      pageSize,
    })

    return ok({ records: result.items, pagination: result.pagination })
  } catch (error) {
    return errorToResponse(error)
  }
}
