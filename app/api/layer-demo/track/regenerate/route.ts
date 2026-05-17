import { fail, ok } from "@/src/server/utils/http"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import {
  readLayerDemoSession,
  toLayerDemoSessionErrorResponse,
} from "@/src/server/services/layer-demo-session-service"
import { trackTransition } from "@/src/server/services/layer-demo-video-track-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type { LayerDemoRegenerateResponse } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      sessionId?: unknown
      transitionId?: unknown
    }
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
    const { ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }
    const transitionId = typeof body.transitionId === "string" ? body.transitionId : ""
    const session = await readLayerDemoSession(sessionId)
    const transition = session.transitions[transitionId]
    const parentNode = transition ? session.nodes[transition.fromNodeId] : undefined
    const childNode = transition ? session.nodes[transition.toNodeId] : undefined
    const hotspot = parentNode?.hotspots.find(
      (item) => item.id === transition?.sourceHotspotId,
    )
    if (!transition || !parentNode || !childNode || !hotspot) {
      return fail("缺少 tracking 重新生成参数", 400, {
        error: "缺少 tracking 重新生成参数",
      })
    }
    const trackSet = await trackTransition({
      sessionId,
      transition,
      parentNode,
      childNode,
      hotspot,
      forceRegenerate: true,
    })
    const nextSession = await readLayerDemoSession(sessionId)
    return ok<LayerDemoRegenerateResponse>({
      session: nextSession,
      childNode,
      transition: nextSession.transitions[transition.id] ?? transition,
      trackSet,
      cached: {
        childNode: true,
        transition: true,
        trackSet: false,
      },
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(error)
    }
    const response = toLayerDemoSessionErrorResponse(error) ?? {
      message: "重新追踪动画轮廓失败",
      status: 500,
    }
    return fail(response.message, response.status, { error: response.message })
  }
}
