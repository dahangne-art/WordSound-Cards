import { requireUser } from "@/src/server/auth/session"
import { getOrderByOrderNo, serializeOrder } from "@/src/server/services/order-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderNo: string }> },
) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const { orderNo } = await context.params
    const order = await getOrderByOrderNo(orderNo, user.id)
    if (!order) {
      return fail("订单不存在", 404)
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
