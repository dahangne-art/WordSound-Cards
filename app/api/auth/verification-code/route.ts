import { z } from "zod"

import { getRequestIp } from "@/src/server/auth/request"
import {
  sendResetPasswordSmsCode,
  sendRegisterSmsCode,
  VerificationCodeRateLimitError,
} from "@/src/server/services/verification-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z.object({
  phone: z.string().min(1),
  purpose: z.enum(["register", "reset_password"]).default("register"),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const sender =
      body.purpose === "reset_password"
        ? sendResetPasswordSmsCode
        : sendRegisterSmsCode
    const result = await sender({
      phone: body.phone,
      clientIp: getRequestIp(request),
      userAgent: request.headers.get("user-agent"),
    })

    return ok(result)
  } catch (error) {
    if (error instanceof VerificationCodeRateLimitError) {
      return fail(error.message, 429, {
        retryAfterSeconds: error.retryAfterSeconds,
      })
    }

    return errorToResponse(error)
  }
}
