import {
  requireSuperadmin,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { getSuperadminGenerationFeedbackStats } from "@/src/server/services/generation-feedback-service"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    await requireSuperadmin()
    const stats = await getSuperadminGenerationFeedbackStats()

    return ok({ stats }, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof Error && error.message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("反馈统计加载失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
