import { requireUser } from "@/src/server/auth/session"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import {
  buildGenerationDownloadFileName,
  getGenerationByNo,
} from "@/src/server/services/generation-service"
import { resolveGenerationDownloadAsset, resolveGenerationAssetUrl } from "@/src/server/services/watermark-render-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail } from "@/src/server/utils/http"

export async function GET(
  request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  let generationNo = ""
  let userId: number | null = null
  let mode = "preview"

  try {
    const user = await requireUser()
    userId = user.id
    ;({ generationNo } = await context.params)
    mode = new URL(request.url).searchParams.get("mode") || "preview"
    const record = await getGenerationByNo(generationNo, user.id)

    if (!record) {
      return fail("生成记录不存在", 404)
    }
    if (!record.imageUrl) {
      return fail("图片尚未生成完成", 409)
    }

    if (mode === "download") {
      const { asset, fileName } = await resolveGenerationDownloadAsset(record, user)
      const downloadFileName =
        record.downloadFileName ||
        fileName ||
        buildGenerationDownloadFileName({
          topic: record.topic,
          provider: record.provider,
          createdAt: record.createdAt,
          batchIndex: record.batchIndex,
        })
      return new Response(asset.buffer, {
        status: 200,
        headers: {
          "Content-Type": asset.mediaType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(downloadFileName)}`,
          "Cache-Control": "private, no-store",
        },
      })
    }

    const assetUrl = await resolveGenerationAssetUrl(record, user)
    const asset = await resolveImageAsset(assetUrl)
    return new Response(asset.buffer, {
      status: 200,
      headers: {
        "Content-Type": asset.mediaType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300, stale-while-revalidate=86400",
      },
    })
  } catch (error) {
    console.error("[generation-asset] error:", {
      generationNo,
      userId,
      mode,
      error,
    })
    return errorToResponse(error)
  }
}
