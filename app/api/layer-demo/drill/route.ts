import { after } from "next/server"

import { fail, ok } from "@/src/server/utils/http"
import {
  createLayerDemoDrillAsync,
  runLayerDemoDrillJob,
  runLayerDemoTransitionJob,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import {
  syncLayerDemoHistoryFromSession,
} from "@/src/server/services/layer-demo-history-service"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type { LayerDemoDrillRequest, LayerDemoDrillResponse } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<LayerDemoDrillRequest>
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
      options: body.options,
    })
    if (!result.ready && result.childJobId && result.job?.status === "queued") {
      const childNodeId = result.job?.targetNodeId
      if (!childNodeId) {
        throw new Error("detail job missing target node")
      }
      after(async () => {
        await runLayerDemoDrillJob({
          userId: user.id,
          sessionId,
          jobId: result.childJobId ?? "",
          parentNodeId,
          hotspotId,
          childNodeId,
          options: body.options,
        })
        await syncLayerDemoHistoryFromSession({
          sessionId,
        }).catch((error) => {
          console.warn("[layer-demo] history drill sync failed:", {
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      })
    } else if (
      result.ready &&
      result.jobs?.transitionJobId &&
      result.childNode
    ) {
      const childNodeId = result.childNode.id
      const transitionJobId = result.jobs.transitionJobId
      after(async () => {
        await runLayerDemoTransitionJob({
          userId: user.id,
          sessionId,
          jobId: transitionJobId,
          parentNodeId,
          hotspotId,
          childNodeId,
          options: body.options,
        })
        await syncLayerDemoHistoryFromSession({
          sessionId,
        }).catch((error) => {
          console.warn("[layer-demo] history transition sync failed:", {
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      })
    }
    if (result.ready) {
      await syncLayerDemoHistoryFromSession({
        sessionId,
      }).catch((error) => {
        console.warn("[layer-demo] history ready sync failed:", {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    return ok<LayerDemoDrillResponse>(result)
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
