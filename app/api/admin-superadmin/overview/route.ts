import {
  requireSuperadmin,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { getSuperadminOverview } from "@/src/server/services/superadmin-service"
import { fail, ok } from "@/src/server/utils/http"
import type { SuperadminUserSort } from "@/types/superadmin"

export const dynamic = "force-dynamic"

function getSort(value: string | null): SuperadminUserSort {
  if (value === "revenue" || value === "generations") return value
  return "recent"
}

export async function GET(request: Request) {
  try {
    await requireSuperadmin()

    const { searchParams } = new URL(request.url)
    const overview = await getSuperadminOverview({
      email: searchParams.get("email") ?? undefined,
      pageSize: Number(searchParams.get("pageSize") || "50"),
      sort: getSort(searchParams.get("sort")),
    })

    return ok(overview, { headers: superadminNoStoreHeaders })
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message === "SUPERADMIN_UNAUTHORIZED") {
      return fail("请先登录", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    return fail("总后台数据加载失败", 500, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
