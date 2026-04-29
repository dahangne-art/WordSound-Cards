import {
  requireSuperadmin,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import {
  auditSuperadminGenerationDiagnosticsAccess,
  getSuperadminGenerationDiagnostics,
} from "@/src/server/services/generation-diagnostics-service"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function GET(
  _request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  try {
    const session = await requireSuperadmin()
    const { generationNo } = await context.params
    const diagnostics = await getSuperadminGenerationDiagnostics(generationNo)

    if (!diagnostics) {
      return fail("生成记录不存在", 404, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    auditSuperadminGenerationDiagnosticsAccess({
      generationNo,
      sessionNonce: session.nonce,
    })

    return ok({ diagnostics }, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof Error && error.message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("生成诊断加载失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
