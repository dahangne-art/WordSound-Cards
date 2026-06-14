import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { getRequestIp } from "@/src/server/auth/request"
import { redeemCode } from "@/src/server/services/redemption-code-service"
import { getSafeUserProfile } from "@/src/server/services/user-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

const schema = z.object({
  code: z.string().trim().min(1).max(64),
  requestId: z.string().trim().min(1).max(64),
})

export async function POST(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const body = schema.parse(await request.json())
    const result = await redeemCode({
      userId: user.id,
      code: body.code,
      requestId: body.requestId,
      clientIp: getRequestIp(request),
    })
    const profile = await getSafeUserProfile(user.id)

    return ok(
      {
        ...result,
        user: profile,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
