import { requireAdmin } from "@/src/server/auth/session"
import { getOrderByOrderNo, serializeOrder } from "@/src/server/services/order-service"
import {
  listPaymentCallbacks,
  listPaymentTransactions,
} from "@/src/server/services/payment-service"
import { listMembershipGrantsByOrderId } from "@/src/server/services/membership-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderNo: string }> },
) {
  try {
    await requireAdmin()
    const { orderNo } = await context.params
    const order = await getOrderByOrderNo(orderNo)
    if (!order) {
      return fail("订单不存在", 404)
    }

    const [transactions, callbacks, membershipGrants] = await Promise.all([
      listPaymentTransactions(order.id),
      listPaymentCallbacks(order.id),
      listMembershipGrantsByOrderId(order.id),
    ])

    return ok({
      order: serializeOrder(order),
      paymentTransactions: transactions,
      paymentCallbacks: callbacks,
      membershipGrants,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
