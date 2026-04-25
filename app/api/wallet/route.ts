import { requireUser } from "@/src/server/auth/session"
import { getWalletSummary } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET() {
  try {
    const user = await requireUser()
    const wallet = await getWalletSummary(user.id)
    return ok({ wallet }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
