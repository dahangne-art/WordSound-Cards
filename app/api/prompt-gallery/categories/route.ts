import { listPromptGalleryCategories } from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET() {
  try {
    const categories = await listPromptGalleryCategories()
    return ok(
      { categories },
      { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
