import { listPublicMembershipPlans } from "@/src/server/services/membership-plan-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET() {
  try {
    const plans = await listPublicMembershipPlans()
    return ok({ plans }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
