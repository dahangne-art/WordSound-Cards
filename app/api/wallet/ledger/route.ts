import { requireUser } from "@/src/server/auth/session"
import { listWalletLedgerByUserId } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)

    const result = await listWalletLedgerByUserId(user.id, page, pageSize)
    return ok(
      {
        ledger: result.items.map((item) => ({
          id: String(item.id),
          ledgerNo: item.ledgerNo,
          changeType: item.changeType,
          direction: item.direction,
          credits: item.credits,
          dailyGiftCredits: item.dailyGiftCredits,
          permanentCredits: item.permanentCredits,
          dailyGiftDate: item.dailyGiftDate,
          balanceBefore: item.balanceBefore,
          balanceAfter: item.balanceAfter,
          remark: item.remark,
          createdAt: item.createdAt,
        })),
        pagination: result.pagination,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
