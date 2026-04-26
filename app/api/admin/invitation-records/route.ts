import { requireAdmin } from "@/src/server/auth/session"
import { listAdminInvitationRecords } from "@/src/server/services/invitation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const records = await listAdminInvitationRecords({
      code: searchParams.get("code") ?? undefined,
      inviterEmail: searchParams.get("inviterEmail") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ records })
  } catch (error) {
    return errorToResponse(error)
  }
}
