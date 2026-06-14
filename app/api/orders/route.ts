import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import {
  createCustomRechargeOrder,
  listOrdersByUser,
  serializeOrder,
} from "@/src/server/services/order-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"
import { parsePaginationParams } from "@/src/server/utils/pagination"

const createOrderSchema = z.object({
  credits: z.coerce.number().int().positive(),
})

export async function POST(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const body = createOrderSchema.parse(await request.json())
    const order = await createCustomRechargeOrder({
      userId: user.id,
      credits: body.credits,
      clientIp: request.headers.get("x-forwarded-for") ?? null,
    })

    if (!order) {
      throw new Error("订单创建失败")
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

export async function GET(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listOrdersByUser(user.id, page, pageSize)

    return ok(
      {
        orders: result.items.map((order) => serializeOrder(order)),
        pagination: result.pagination,
        summary: result.summary,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
