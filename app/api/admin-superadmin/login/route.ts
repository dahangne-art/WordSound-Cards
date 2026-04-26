import { z } from "zod"

import { getRequestIp } from "@/src/server/auth/request"
import {
  createSuperadminSession,
  isValidSuperadminPassword,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import {
  AuthLockedError,
  assertAuthAllowed,
  clearAuthFailures,
  recordAuthFailure,
} from "@/src/server/services/auth-guard-service"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

const schema = z.object({
  password: z.string(),
})

function lockedResponse(retryAfterSeconds: number) {
  return fail(
    "错误次数过多，请 10 分钟后再试",
    429,
    {
      retryAfterSeconds,
    },
    {
      headers: superadminNoStoreHeaders,
    },
  )
}

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const guardInput = {
      scope: "superadmin_login" as const,
      identifier: "superadmin",
      clientIp: getRequestIp(request),
    }

    await assertAuthAllowed(guardInput)

    if (!isValidSuperadminPassword(body.password)) {
      const nextState = await recordAuthFailure({
        ...guardInput,
        reason: "password",
      })

      if (nextState.locked) {
        return lockedResponse(nextState.retryAfterSeconds)
      }

      return fail("口令错误", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    await clearAuthFailures(guardInput)
    await createSuperadminSession()
    return ok({}, { headers: superadminNoStoreHeaders })
  } catch (error) {
    if (error instanceof AuthLockedError) {
      return lockedResponse(error.retryAfterSeconds)
    }

    return fail("口令错误", 401, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
