import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { getWechatOauthOpenid } from "@/src/server/integrations/wechat/native"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

const schema = z.object({
  code: z.string().trim().min(1),
})

export async function POST(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    await requireUser()
    const body = schema.parse(await request.json())
    const result = await getWechatOauthOpenid(body.code)

    return ok(result, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
