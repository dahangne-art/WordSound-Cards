import { requireUser } from "@/src/server/auth/session"
import { listLayerDemoHistoryByUser } from "@/src/server/services/layer-demo-history-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams, {
      maxPageSize: 50,
    })
    const result = await listLayerDemoHistoryByUser({
      userId: user.id,
      page,
      pageSize,
    })

    return ok(
      {
        sessions: result.items,
        pagination: result.pagination,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
