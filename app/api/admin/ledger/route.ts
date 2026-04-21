import { requireAdmin } from "@/src/server/auth/session"
import { listAdminWalletLedger } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const ledger = await listAdminWalletLedger({
      userEmail: searchParams.get("email") ?? undefined,
      changeType: searchParams.get("changeType") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ ledger })
  } catch (error) {
    return errorToResponse(error)
  }
}
