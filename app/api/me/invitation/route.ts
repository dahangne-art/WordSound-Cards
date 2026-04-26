import { requireUser } from "@/src/server/auth/session"
import { getUserInvitationSummary } from "@/src/server/services/invitation-service"
import { getPublicAppOrigin } from "@/src/server/utils/app-origin"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const origin = getPublicAppOrigin(request)
    const invitation = await getUserInvitationSummary(user.id, origin)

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
