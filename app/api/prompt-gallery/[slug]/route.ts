import { getPromptGalleryItemBySlug } from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const item = await getPromptGalleryItemBySlug(slug)
    if (!item) {
      return fail("提示词不存在", 404)
    }

    return ok(
      { item },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
