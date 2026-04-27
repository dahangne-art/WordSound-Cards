import { requireAdmin } from "@/src/server/auth/session"
import { listAdminInvitationRebateRecords } from "@/src/server/services/invitation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminInvitationRebateRecords({
      inviterEmail: searchParams.get("inviterEmail") ?? undefined,
      inviteeEmail: searchParams.get("inviteeEmail") ?? undefined,
      orderNo: searchParams.get("orderNo") ?? undefined,
      page,
      pageSize,
    })

    return ok(
      { records: result.items, pagination: result.pagination },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
