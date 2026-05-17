import { fail, ok } from "@/src/server/utils/http"
import { requireUser } from "@/src/server/auth/session"
import { runAutoLabelEngine } from "@/src/server/autolabel/autolabel-engine"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { errorToResponse } from "@/src/server/utils/error-response"
import type { LayerDemoHotspot } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    await requireUser()
    const body = (await req.json().catch(() => ({}))) as {
      pageId?: unknown
      userPrompt?: unknown
      imagePrompt?: unknown
      imageUrl?: unknown
      imageWidth?: unknown
      imageHeight?: unknown
      hotspots?: unknown
      groundingProvider?: unknown
      segmentationProvider?: unknown
    }
    if (typeof body.imageUrl !== "string" || !body.imageUrl.trim()) {
      return fail("缺少 imageUrl", 400, { error: "缺少 imageUrl" })
    }
    if (!Array.isArray(body.hotspots)) {
      return fail("缺少 hotspots", 400, { error: "缺少 hotspots" })
    }

    const asset = await resolveImageAsset(body.imageUrl)
    const result = await runAutoLabelEngine({
      pageId:
        typeof body.pageId === "string" && body.pageId.trim()
          ? body.pageId.trim()
          : `adhoc_${Date.now()}`,
      userPrompt: typeof body.userPrompt === "string" ? body.userPrompt : "",
      imagePrompt: typeof body.imagePrompt === "string" ? body.imagePrompt : "",
      imageUrl: body.imageUrl,
      imageBuffer: asset.buffer,
      imageMediaType: asset.mediaType,
      imageWidth: typeof body.imageWidth === "number" ? body.imageWidth : 1536,
      imageHeight: typeof body.imageHeight === "number" ? body.imageHeight : 864,
      hotspots: body.hotspots as LayerDemoHotspot[],
      groundingProvider:
        typeof body.groundingProvider === "string" && body.groundingProvider.trim()
          ? body.groundingProvider.trim()
          : undefined,
      segmentationProvider:
        typeof body.segmentationProvider === "string" && body.segmentationProvider.trim()
          ? body.segmentationProvider.trim()
          : undefined,
    })

    return ok({ result })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(error)
    }
    const message = error instanceof Error ? error.message : "自动分割失败"
    return fail("自动分割失败", 500, { error: message.slice(0, 160) })
  }
}
