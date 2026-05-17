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
      imageUrl?: unknown
      imageWidth?: unknown
      imageHeight?: unknown
      hotspot?: unknown
      provider?: unknown
    }
    if (typeof body.imageUrl !== "string" || !body.imageUrl.trim()) {
      return fail("缺少 imageUrl", 400, { error: "缺少 imageUrl" })
    }
    if (!body.hotspot || typeof body.hotspot !== "object") {
      return fail("缺少 hotspot", 400, { error: "缺少 hotspot" })
    }
    const asset = await resolveImageAsset(body.imageUrl)
    const result = await runAutoLabelEngine({
      pageId:
        typeof body.pageId === "string" && body.pageId.trim()
          ? body.pageId.trim()
          : `remask_${Date.now()}`,
      userPrompt: "",
      imagePrompt: "",
      imageUrl: body.imageUrl,
      imageBuffer: asset.buffer,
      imageMediaType: asset.mediaType,
      imageWidth: typeof body.imageWidth === "number" ? body.imageWidth : 1536,
      imageHeight: typeof body.imageHeight === "number" ? body.imageHeight : 864,
      hotspots: [body.hotspot as LayerDemoHotspot],
      segmentationProvider:
        typeof body.provider === "string" && body.provider.trim()
          ? body.provider.trim()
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
    const message = error instanceof Error ? error.message : "重新分割失败"
    return fail("重新分割失败", 500, { error: message.slice(0, 160) })
  }
}
