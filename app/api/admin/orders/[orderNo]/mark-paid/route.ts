import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import { getOrderByOrderNo } from "@/src/server/services/order-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { db } from "@/src/server/db"
import { orders } from "@/src/server/db/schema"
import { eq } from "drizzle-orm"
import { applyWalletChange } from "@/src/server/services/wallet-service"
import { nowIso } from "@/src/server/utils/time"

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

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          status: "paid",
          paidAt: nowIso(),
          updatedAt: nowIso(),
        })
        .where(eq(orders.id, order.id))

      await applyWalletChange(tx, {
        userId: order.userId,
        changeType: "recharge",
        direction: "in",
        credits: order.credits + order.bonusCredits,
        relatedOrderId: order.id,
        remark: `管理员补单 ${order.orderNo}`,
        operatorUserId: admin.id,
      })
    })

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
