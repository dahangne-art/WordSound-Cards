import { listPublicMembershipPlans } from "@/src/server/services/membership-plan-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

export async function GET() {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const plans = await listPublicMembershipPlans()
    return ok({ plans }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
