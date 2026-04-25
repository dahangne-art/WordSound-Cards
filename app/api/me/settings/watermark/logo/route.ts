import { requireUser } from "@/src/server/auth/session"
import { persistImageBuffer } from "@/src/server/integrations/storage"
import {
  createWatermarkLogoFileName,
  deleteUserWatermarkLogo,
  saveUserWatermarkLogo,
} from "@/src/server/services/user-watermark-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const MAX_LOGO_FILE_SIZE = 2 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"])

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    const formData = await request.formData()
    const file = formData.get("file")

    if (!(file instanceof File)) {
      return fail("请上传机构 Logo 文件", 400)
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return fail("仅支持 PNG、JPG、WEBP 图片", 400)
    }
    if (file.size <= 0) {
      return fail("上传文件不能为空", 400)
    }
    if (file.size > MAX_LOGO_FILE_SIZE) {
      return fail("Logo 文件不能超过 2MB", 400)
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const logoUrl = await persistImageBuffer({
      buffer,
      mediaType: file.type,
      directorySegments: ["uploads", "watermarks", "logos", `u_${user.id}`],
      fileName: createWatermarkLogoFileName(user.id),
    })

    const profile = await saveUserWatermarkLogo(user.id, logoUrl)
    return ok({
      user: profile,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function DELETE() {
  try {
    const user = await requireUser()
    const profile = await deleteUserWatermarkLogo(user.id)
    return ok({
      user: profile,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
