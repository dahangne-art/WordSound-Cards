import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { createMembershipOrder, serializeOrder } from "@/src/server/services/order-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

const createMembershipOrderSchema = z.object({
  planId: z.coerce.number().int().positive(),
})

export async function POST(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const body = createMembershipOrderSchema.parse(await request.json())
    const order = await createMembershipOrder({
      userId: user.id,
      planId: body.planId,
      clientIp: request.headers.get("x-forwarded-for") ?? null,
    })

    if (!order) {
      throw new Error("会员订单创建失败")
    }

    return ok(
      {
        order: serializeOrder(order),
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
