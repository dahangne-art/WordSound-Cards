import { z } from "zod"

import { createSession } from "@/src/server/auth/session"
import { getRequestIp } from "@/src/server/auth/request"
import { createUser, getSafeUserProfile } from "@/src/server/services/user-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { SESSION_TTL_DAYS } from "@/src/server/config/business"

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().trim().max(100).optional(),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const user = await createUser(body)

    await createSession(user.id, {
      ip: request.headers.get("x-forwarded-for") ?? null,
      userAgent: request.headers.get("user-agent"),
      ttlDays: SESSION_TTL_DAYS,
    })

    const profile = await getSafeUserProfile(user.id)
    return ok({
      user: profile,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
