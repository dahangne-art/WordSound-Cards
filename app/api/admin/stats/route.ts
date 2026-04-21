import { requireAdmin } from "@/src/server/auth/session"
import { getAdminStats } from "@/src/server/services/admin-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { fenToYuan } from "@/src/server/utils/money"

export async function GET() {
  try {
    await requireAdmin()
    const stats = await getAdminStats()
    return ok({
      stats: {
        ...stats,
        todayPaidAmount: fenToYuan(stats.todayPaidAmountFen),
      },
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
