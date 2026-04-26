import {
  requireSuperadmin,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { listSuperadminGenerationFeedbackCases } from "@/src/server/services/generation-feedback-service"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

function getBool(value: string | null) {
  return value === "1" || value === "true"
}

export async function GET(request: Request) {
  try {
    await requireSuperadmin()
    const { searchParams } = new URL(request.url)
    const result = await listSuperadminGenerationFeedbackCases({
      status: searchParams.get("status") ?? undefined,
      email: searchParams.get("email") ?? undefined,
      phone: searchParams.get("phone") ?? undefined,
      problemType: searchParams.get("problemType") ?? undefined,
      provider: searchParams.get("provider") ?? undefined,
      sceneKey: searchParams.get("sceneKey") ?? undefined,
      reachedLimit: getBool(searchParams.get("reachedLimit")),
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok(result, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof Error && error.message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("反馈列表加载失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
