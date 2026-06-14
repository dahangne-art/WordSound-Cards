import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { createWechatPaymentForOrder } from "@/src/server/services/payment-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

const schema = z.object({
  orderNo: z.string().trim().min(1),
})

export async function POST(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const body = schema.parse(await request.json())
    const payment = await createWechatPaymentForOrder({
      userId: user.id,
      orderNo: body.orderNo,
    })

    return ok({ payment }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorToResponse(error)
  }
}
