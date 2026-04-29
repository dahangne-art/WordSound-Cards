import { z } from "zod"

import { resetUserPasswordByPhone } from "@/src/server/services/user-service"
import { verifyResetPasswordSmsCode } from "@/src/server/services/verification-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  phone: z.string().min(1),
  verificationCode: z.string().regex(/^\d{6}$/, "请输入6位短信验证码"),
  newPassword: z.string().min(6, "密码至少需要6位"),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const verified = await verifyResetPasswordSmsCode({
      phone: body.phone,
      code: body.verificationCode,
    })

    await resetUserPasswordByPhone({
      phone: verified.phone,
      newPassword: body.newPassword,
    })

    return ok({ reset: true })
  } catch (error) {
    return errorToResponse(error)
  }
}
