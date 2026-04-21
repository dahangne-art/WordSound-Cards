import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { updatePackage } from "@/src/server/services/package-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  packageCode: z.string().trim().optional(),
  name: z.string().trim().optional(),
  priceFen: z.coerce.number().int().positive().optional(),
  credits: z.coerce.number().int().positive().optional(),
  bonusCredits: z.coerce.number().int().min(0).optional(),
  description: z.string().nullable().optional(),
  isPopular: z.boolean().optional(),
  status: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().optional(),
})

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const body = schema.parse(await request.json())
    await updatePackage(Number(id), body)
    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "package_update",
      targetType: "credit_package",
      targetId: Number(id),
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })
    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
