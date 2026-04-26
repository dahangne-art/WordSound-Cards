import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { updateInvitationCode } from "@/src/server/services/invitation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const updateSchema = z.object({
  name: z.string().trim().max(100).nullable().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  inviteeRewardCredits: z.coerce.number().int().min(0).optional(),
  inviterRewardCredits: z.coerce.number().int().min(0).optional(),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
})

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const body = updateSchema.parse(await request.json())
    const updateInput = {
      ...body,
      ...(body.startsAt !== undefined ? { startsAt: body.startsAt || null } : {}),
      ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt || null } : {}),
    }

    await updateInvitationCode(Number(id), updateInput)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "invitation_code_update",
      targetType: "invitation_code",
      targetId: Number(id),
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
