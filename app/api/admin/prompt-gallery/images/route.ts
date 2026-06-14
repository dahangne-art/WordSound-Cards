import { requireAdmin } from "@/src/server/auth/session"
import {
  transferPromptGalleryImage,
  uploadPromptGalleryImage,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function POST(request: Request) {
  try {
    await requireAdmin()
    const contentType = request.headers.get("content-type") || ""

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData()
      const file = formData.get("file")
      if (!(file instanceof File)) {
        throw new Error("缺少图片文件")
      }
      const itemIdValue = formData.get("itemId")
      const itemId =
        typeof itemIdValue === "string" && itemIdValue.trim()
          ? Number(itemIdValue)
          : null
      const result = await uploadPromptGalleryImage({
        file,
        itemId: Number.isInteger(itemId) ? itemId : null,
      })
      return ok(result)
    }

    const body = await request.json()
    if (typeof body?.imageUrl !== "string") {
      throw new Error("缺少图片 URL")
    }
    const result = await transferPromptGalleryImage({ imageUrl: body.imageUrl })
    return ok(result)
  } catch (error) {
    return errorToResponse(error)
  }
}
