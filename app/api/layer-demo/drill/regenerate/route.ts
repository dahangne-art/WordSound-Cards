import { after } from "next/server"

import { fail, ok } from "@/src/server/utils/http"
import {
  createLayerDemoDrillAsync,
  runLayerDemoDrillJob,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import {
  syncLayerDemoHistoryFromSession,
} from "@/src/server/services/layer-demo-history-service"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type {
  LayerDemoRegenerateRequest,
  LayerDemoRegenerateResponse,
} from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<LayerDemoRegenerateRequest>
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
    const parentNodeId = typeof body.parentNodeId === "string" ? body.parentNodeId : ""
    const hotspotId = typeof body.hotspotId === "string" ? body.hotspotId : ""
    const { user, ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }

    const result = await createLayerDemoDrillAsync({
      userId: user.id,
      sessionId,
      parentNodeId,
      hotspotId,
      options: {
        ...body.options,
        forceRegenerateChild: true,
        generateTransition: false,
        trackTransition: false,
        generateLoopVideo: false,
      },
    })
    const childNodeId = result.job?.targetNodeId
    if (result.childJobId && childNodeId) {
      after(async () => {
        await runLayerDemoDrillJob({
          userId: user.id,
          sessionId,
          jobId: result.childJobId ?? "",
          parentNodeId,
          hotspotId,
          childNodeId,
          options: {
            ...body.options,
            forceRegenerateChild: true,
            generateTransition: false,
            trackTransition: false,
            generateLoopVideo: false,
          },
        })
        await syncLayerDemoHistoryFromSession({ sessionId }).catch((error) => {
          console.warn("[layer-demo] history drill regenerate sync failed:", {
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      })
    }

    return ok<LayerDemoRegenerateResponse>(result, { status: 202 })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(error)
    }
    if (error instanceof Error && error.message.includes("余额不足")) {
      return fail(error.message, 400, { error: error.message })
    }
    const response = toLayerDemoAsyncWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
