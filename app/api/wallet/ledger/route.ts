import { requireUser } from "@/src/server/auth/session"
import { listWalletLedgerByUserId } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const page = Number(searchParams.get("page") || "1")
    const pageSize = Number(searchParams.get("pageSize") || "20")

    const ledger = await listWalletLedgerByUserId(user.id, page, pageSize)
    return ok(
      {
        ledger: ledger.map((item) => ({
          id: String(item.id),
          ledgerNo: item.ledgerNo,
          changeType: item.changeType,
          direction: item.direction,
          credits: item.credits,
          balanceBefore: item.balanceBefore,
          balanceAfter: item.balanceAfter,
          remark: item.remark,
          createdAt: item.createdAt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
