import { requireUser } from "@/src/server/auth/session"
import { persistImageBuffer } from "@/src/server/integrations/storage"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { beijingYearMonth } from "@/src/server/utils/time"

const MAX_REFERENCE_IMAGE_SIZE = 12 * 1024 * 1024
const ALLOWED_REFERENCE_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
])

function createReferenceImageFileName(userId: number) {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  return `ref-u${userId}-${Date.now()}-${random}`
}

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    const formData = await request.formData()
    const file = formData.get("file")

    if (!(file instanceof File)) {
      return fail("请上传参考图", 400)
    }
    if (!ALLOWED_REFERENCE_IMAGE_TYPES.has(file.type)) {
      return fail("仅支持 PNG、JPG、WEBP 图片", 400)
    }
    if (file.size <= 0) {
      return fail("上传文件不能为空", 400)
    }
    if (file.size > MAX_REFERENCE_IMAGE_SIZE) {
      return fail("参考图不能超过 12MB", 400)
    }

    const { year, month } = beijingYearMonth()
    const buffer = Buffer.from(await file.arrayBuffer())
    const url = await persistImageBuffer({
      buffer,
      mediaType: file.type,
      directorySegments: [
        "uploads",
        "generation-references",
        `u_${user.id}`,
        year,
        month,
      ],
      fileName: createReferenceImageFileName(user.id),
    })

    return ok({
      referenceImage: {
        url,
        fileName: file.name,
        mediaType: file.type,
        size: file.size,
      },
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
