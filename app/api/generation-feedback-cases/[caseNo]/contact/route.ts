import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { submitGenerationFeedbackContact } from "@/src/server/services/generation-feedback-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z.object({
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().min(5).max(20).optional().or(z.literal("")),
  notifyChannel: z.enum(["sms", "email", "both"]),
  note: z.string().trim().max(1000).optional().nullable(),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ caseNo: string }> },
) {
  try {
    const user = await requireUser()
    const { caseNo } = await context.params
    const body = schema.parse(await request.json())

    const result = await submitGenerationFeedbackContact({
      userId: user.id,
      caseNo,
      email: body.email || null,
      phone: body.phone || null,
      notifyChannel: body.notifyChannel,
      note: body.note,
    })

    return ok(result)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("联系方式格式不正确", 400)
    }

    if (error instanceof Error) {
      if (error.message === "反馈记录不存在") {
        return fail(error.message, 404)
      }
      if (
        error.message === "请至少留下手机号或邮箱" ||
        error.message === "请选择通知方式"
      ) {
        return fail(error.message, 400)
      }
    }

    return errorToResponse(error)
  }
}
