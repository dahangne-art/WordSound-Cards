import { requireAdmin } from "@/src/server/auth/session"
import { listAdminWalletLedger } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminWalletLedger({
      userEmail: searchParams.get("email") ?? undefined,
      changeType: searchParams.get("changeType") ?? undefined,
      page,
      pageSize,
    })

    return ok({ ledger: result.items, pagination: result.pagination })
  } catch (error) {
    return errorToResponse(error)
  }
}
