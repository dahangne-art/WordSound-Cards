import { requireUser } from "@/src/server/auth/session"
import { listUserRedemptionRecords } from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listUserRedemptionRecords(user.id, page, pageSize)

    return ok(
      {
        records: result.items,
        pagination: result.pagination,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
