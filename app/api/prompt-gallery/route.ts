import {
  listPromptGalleryItems,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

function parseBoolean(value: string | null) {
  if (value === "1" || value === "true") return true
  if (value === "0" || value === "false") return false
  return undefined
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams, {
      defaultPageSize: 24,
      maxPageSize: 60,
    })
    const result = await listPromptGalleryItems({
      page,
      pageSize,
      q: searchParams.get("q") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      model: searchParams.get("model") ?? undefined,
      source: searchParams.get("source") ?? undefined,
      featured: parseBoolean(searchParams.get("featured")),
      includePrompt: parseBoolean(searchParams.get("includePrompt")),
    })

    return ok(
      { items: result.items, pagination: result.pagination },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
