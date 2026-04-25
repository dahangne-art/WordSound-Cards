import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { updateUserWatermarkSettings } from "@/src/server/services/user-watermark-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  institutionName: z.string().trim().max(100).optional(),
  enabled: z.boolean().optional(),
})

export async function PUT(request: Request) {
  try {
    const user = await requireUser()
    const body = schema.parse(await request.json())
    const profile = await updateUserWatermarkSettings(user.id, body)

    return ok({
      user: profile,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
