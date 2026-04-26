import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { getWechatOauthOpenid } from "@/src/server/integrations/wechat/native"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  code: z.string().trim().min(1),
})

export async function POST(request: Request) {
  try {
    await requireUser()
    const body = schema.parse(await request.json())
    const result = await getWechatOauthOpenid(body.code)

    return ok(result, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
