import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createPackage,
  listAdminPackages,
} from "@/src/server/services/package-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const schema = z.object({
  packageCode: z.string().trim().min(1),
  name: z.string().trim().min(1),
  priceFen: z.coerce.number().int().positive(),
  credits: z.coerce.number().int().positive(),
  bonusCredits: z.coerce.number().int().min(0).default(0),
  description: z.string().trim().optional(),
  isPopular: z.boolean().optional(),
  status: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().optional(),
})

export async function GET() {
  try {
    await requireAdmin()
    const packages = await listAdminPackages()
    return ok({ packages })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = schema.parse(await request.json())
    await createPackage(body)
    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "package_create",
      targetType: "credit_package",
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })
    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
