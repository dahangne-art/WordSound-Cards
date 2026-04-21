import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { applyWalletChange } from "@/src/server/services/wallet-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { db } from "@/src/server/db"

const schema = z.object({
  userId: z.coerce.number().int().positive(),
  direction: z.enum(["in", "out"]),
  credits: z.coerce.number().int().positive(),
  remark: z.string().trim().min(1),
})

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = schema.parse(await request.json())

    await db.transaction(async (tx) => {
      await applyWalletChange(tx, {
        userId: body.userId,
        changeType: "admin_adjust",
        direction: body.direction,
        credits: body.credits,
        remark: body.remark,
        operatorUserId: admin.id,
      })
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "wallet_adjust",
      targetType: "user",
      targetId: body.userId,
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
