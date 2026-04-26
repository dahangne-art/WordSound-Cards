import { requireAdmin } from "@/src/server/auth/session"
import { listAdminInvitationRebateRecords } from "@/src/server/services/invitation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const records = await listAdminInvitationRebateRecords({
      inviterEmail: searchParams.get("inviterEmail") ?? undefined,
      inviteeEmail: searchParams.get("inviteeEmail") ?? undefined,
      orderNo: searchParams.get("orderNo") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ records }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
