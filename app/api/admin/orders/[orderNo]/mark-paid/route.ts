import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { getOrderByOrderNo } from "@/src/server/services/order-service"
import { fulfillPaidOrder } from "@/src/server/services/payment-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { db } from "@/src/server/db"
import { orders, paymentTransactions } from "@/src/server/db/schema"
import { desc, eq } from "drizzle-orm"

export async function POST(
  request: Request,
  context: { params: Promise<{ orderNo: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { orderNo } = await context.params
    const order = await getOrderByOrderNo(orderNo)
    if (!order) {
      return fail("订单不存在", 404)
    }

    if (order.status === "paid") {
      return ok({ alreadyPaid: true })
    }

    let alreadyPaid = false
    await db.transaction(async (tx) => {
      const [freshOrder] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .limit(1)
        .for("update")

      if (!freshOrder) {
        throw new Error("订单不存在")
      }

      if (freshOrder.status === "paid") {
        alreadyPaid = true
        return
      }

      const [latestTransaction] = await tx
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.orderId, freshOrder.id))
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(1)

      if (!latestTransaction) {
        throw new Error("缺少支付流水，无法人工补单")
      }

      await fulfillPaidOrder(tx, {
        order: freshOrder,
        paymentTransactionId: latestTransaction.id,
        transactionId:
          latestTransaction.channelTransactionNo ?? `manual-${freshOrder.orderNo}`,
      })
    })

    if (alreadyPaid) {
      return ok({ alreadyPaid: true })
    }

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "order_mark_paid",
      targetType: "order",
      targetId: order.id,
      detailJson: { orderNo: order.orderNo },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
