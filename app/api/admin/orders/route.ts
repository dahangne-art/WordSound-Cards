import { requireAdmin } from "@/src/server/auth/session"
import { listAdminOrders, serializeOrder } from "@/src/server/services/order-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminOrders({
      status: searchParams.get("status") ?? undefined,
      payChannel: searchParams.get("payChannel") ?? undefined,
      userId: searchParams.get("userId")
        ? Number(searchParams.get("userId"))
        : undefined,
      email: searchParams.get("email") ?? undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      page,
      pageSize,
    })

    return ok({
      orders: result.items.map((order) => ({
        ...serializeOrder(order),
        email: order.email,
      })),
      pagination: result.pagination,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
