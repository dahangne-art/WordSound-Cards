import { requireUser } from "@/src/server/auth/session"
import { listUnreadAnnouncementsForUser } from "@/src/server/services/announcement-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET() {
  try {
    const user = await requireUser()
    const announcements = await listUnreadAnnouncementsForUser(user.id)

    return ok(
      { announcements },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
