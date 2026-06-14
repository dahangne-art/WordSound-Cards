import { z } from "zod"

import { createSession } from "@/src/server/auth/session"
import { getRequestIp } from "@/src/server/auth/request"
import { createUser, getSafeUserProfile } from "@/src/server/services/user-service"
import { verifyRegisterSmsCode } from "@/src/server/services/verification-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { SESSION_TTL_DAYS } from "@/src/server/config/business"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"

const schema = z.object({
  email: z.string().email(),
  phone: z.string().min(1),
  password: z.string().min(6),
  name: z.string().trim().max(100).optional(),
  verificationCode: z.string().min(1),
  inviteCode: z.string().trim().max(32).optional(),
})

export async function POST(request: Request) {
  try {
    if (isOpenSourceSingleUserMode()) {
      return fail(
        isLocalAppConfigured()
          ? "本地开源模式不开放注册，请直接使用"
          : "请先完成首次配置",
        403,
      )
    }

    const body = schema.parse(await request.json())
    const ip = getRequestIp(request)
    const verified = await verifyRegisterSmsCode({
      phone: body.phone,
      code: body.verificationCode,
    })
    const user = await createUser({
      email: body.email,
      phone: verified.phone,
      password: body.password,
      name: body.name,
      inviteCode: body.inviteCode,
      clientIp: ip,
    })

    await createSession(user.id, {
      ip,
      userAgent: request.headers.get("user-agent"),
      ttlDays: SESSION_TTL_DAYS,
    })

    const profile = await getSafeUserProfile(user.id)
    return ok({
      user: profile,
      invitation: user.invitationResult ?? null,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
