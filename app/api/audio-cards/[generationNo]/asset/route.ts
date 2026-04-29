import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { getPublicAudioCardAssetContext } from "@/src/server/services/audio-card-public-service"
import { resolveGenerationAssetUrl } from "@/src/server/services/watermark-render-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail } from "@/src/server/utils/http"

export async function GET(
  request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  try {
    const mode = new URL(request.url).searchParams.get("mode")
    if (mode && mode !== "preview") {
      return fail("公开词卡图片不支持下载模式", 400)
    }

    const { generationNo } = await context.params
    const result = await getPublicAudioCardAssetContext(generationNo)

    if (result.status === "not_found") {
      return fail("词卡不存在", 404)
    }
    if (result.status === "not_ready") {
      return fail("词卡尚未生成完成", 409)
    }

    const assetUrl = await resolveGenerationAssetUrl(result.record, result.user)
    const asset = await resolveImageAsset(assetUrl)
    return new Response(asset.buffer, {
      status: 200,
      headers: {
        "Content-Type": asset.mediaType,
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
      },
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
