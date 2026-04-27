import { requireAdmin } from "@/src/server/auth/session"
import { listAdminUsers } from "@/src/server/services/user-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminUsers({
      email: searchParams.get("email") ?? undefined,
      role: searchParams.get("role") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      page,
      pageSize,
    })

    return ok({ users: result.items, pagination: result.pagination })
  } catch (error) {
    return errorToResponse(error)
  }
}
