import { requireUser } from "@/src/server/auth/session"
import { getUserInvitationSummary } from "@/src/server/services/invitation-service"
import { getPublicAppOrigin } from "@/src/server/utils/app-origin"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const origin = getPublicAppOrigin(request)
    const { searchParams } = new URL(request.url)
    const recordsPagination = parsePaginationParams(searchParams, {
      pageParam: "recordsPage",
    })
    const rebatePagination = parsePaginationParams(searchParams, {
      pageParam: "rebatePage",
    })
    const invitation = await getUserInvitationSummary(user.id, origin, {
      recordsPage: recordsPagination.page,
      rebatePage: rebatePagination.page,
      pageSize: recordsPagination.pageSize,
    })

    return ok(
      {
        invitation,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
