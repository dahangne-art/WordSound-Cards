import { z } from "zod"

import {
  requireSuperadmin,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import {
  getSuperadminGenerationFeedbackCaseDetail,
  updateSuperadminGenerationFeedbackCase,
} from "@/src/server/services/generation-feedback-service"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

const updateSchema = z.object({
  action: z.enum(["resolved", "closed", "note"]),
  note: z.string().trim().max(1000).optional().nullable(),
})

export async function GET(
  _request: Request,
  context: { params: Promise<{ caseNo: string }> },
) {
  try {
    await requireSuperadmin()
    const { caseNo } = await context.params
    const detail = await getSuperadminGenerationFeedbackCaseDetail(caseNo)
    if (!detail) {
      return fail("反馈记录不存在", 404, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return ok({ detail }, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof Error && error.message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("反馈详情加载失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ caseNo: string }> },
) {
  try {
    await requireSuperadmin()
    const { caseNo } = await context.params
    const body = updateSchema.parse(await request.json())
    const result = await updateSuperadminGenerationFeedbackCase({
      caseNo,
      action: body.action,
      note: body.note,
    })

    return ok(result, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }
    if (error instanceof Error && error.message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }
    if (error instanceof Error && error.message === "反馈记录不存在") {
      return fail(error.message, 404, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("反馈记录更新失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
