import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { updateRedemptionCode } from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const rewardTypeSchema = z.enum(["credits", "vip_days", "mixed"])

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(255).nullable().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  rewardType: rewardTypeSchema.optional(),
  rewardCredits: z.coerce.number().int().min(0).optional(),
  rewardVipDays: z.coerce.number().int().min(0).optional(),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  perUserLimit: z.coerce.number().int().positive().optional(),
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
      ...(body.description !== undefined
        ? { description: body.description || null }
        : {}),
      ...(body.startsAt !== undefined ? { startsAt: body.startsAt || null } : {}),
      ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt || null } : {}),
    }

    await updateRedemptionCode(Number(id), updateInput)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "redemption_code_update",
      targetType: "redemption_code",
      targetId: Number(id),
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params

    await updateRedemptionCode(Number(id), {
      status: "inactive",
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "redemption_code_void",
      targetType: "redemption_code",
      targetId: Number(id),
      detailJson: { status: "inactive" },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
