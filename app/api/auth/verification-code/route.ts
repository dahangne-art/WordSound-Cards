import { z } from "zod"

import { getRequestIp } from "@/src/server/auth/request"
import {
  sendRegisterSmsCode,
  VerificationCodeRateLimitError,
} from "@/src/server/services/verification-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z.object({
  phone: z.string().min(1),
  purpose: z.literal("register").default("register"),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const result = await sendRegisterSmsCode({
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
