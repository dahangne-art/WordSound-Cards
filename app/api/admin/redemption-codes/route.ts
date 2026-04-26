import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createCreditRedemptionCodes,
  listAdminRedemptionCodes,
} from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const createSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(500).default(1),
  rewardCredits: z.coerce.number().int().positive(),
})

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const codes = await listAdminRedemptionCodes({
      code: searchParams.get("code") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      rewardType: searchParams.get("rewardType") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({ codes })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = createSchema.parse(await request.json())

    const codes = await createCreditRedemptionCodes({
      quantity: body.quantity,
      rewardCredits: body.rewardCredits,
      adminUserId: admin.id,
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "redemption_code_create",
      targetType: "redemption_code",
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ codes })
  } catch (error) {
    return errorToResponse(error)
  }
}
