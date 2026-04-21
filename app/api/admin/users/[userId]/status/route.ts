import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { getRequestIp } from "@/src/server/auth/request"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { updateUserStatus } from "@/src/server/services/user-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  status: z.enum(["active", "disabled"]),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { userId } = await context.params
    const body = schema.parse(await request.json())
    const targetUserId = Number(userId)

    await updateUserStatus(targetUserId, body.status)
    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "user_status_update",
      targetType: "user",
      targetId: targetUserId,
      detailJson: { status: body.status },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
