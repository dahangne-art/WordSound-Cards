import { requireUser } from "@/src/server/auth/session"
import { markAnnouncementRead } from "@/src/server/services/announcement-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

function parseId(value: string) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("公告 ID 不正确")
  }
  return id
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser()
    const { id } = await context.params
    await markAnnouncementRead({
      announcementId: parseId(id),
      userId: user.id,
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
