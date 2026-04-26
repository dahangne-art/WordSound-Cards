import { requireAdmin } from "@/src/server/auth/session"
import { listAdminRedemptionRecords } from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const records = await listAdminRedemptionRecords({
      code: searchParams.get("code") ?? undefined,
      userEmail: searchParams.get("userEmail") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ records })
  } catch (error) {
    return errorToResponse(error)
  }
}
