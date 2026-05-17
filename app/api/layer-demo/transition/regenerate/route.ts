import { after } from "next/server"

import { fail, ok } from "@/src/server/utils/http"
import {
  runLayerDemoTransitionJob,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import {
  assertLayerDemoCreditsAvailable,
  prepareLayerDemoJobBilling,
} from "@/src/server/services/layer-demo-billing-service"
import { createLayerDemoJob, markLayerDemoJobFailed } from "@/src/server/services/layer-demo-job-store"
import { syncLayerDemoHistoryFromSession } from "@/src/server/services/layer-demo-history-service"
import { readLayerDemoSession } from "@/src/server/services/layer-demo-session-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type { LayerDemoRegenerateResponse } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      sessionId?: unknown
      parentNodeId?: unknown
      childNodeId?: unknown
      hotspotId?: unknown
    }
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
    const { user, ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }

    const session = await readLayerDemoSession(sessionId)
    const parentNode =
      typeof body.parentNodeId === "string" ? session.nodes[body.parentNodeId] : undefined
    const childNode =
      typeof body.childNodeId === "string" ? session.nodes[body.childNodeId] : undefined
    const hotspot =
      parentNode && typeof body.hotspotId === "string"
        ? parentNode.hotspots.find((item) => item.id === body.hotspotId)
        : undefined
    if (!parentNode || !childNode || !hotspot) {
      return fail("缺少 transition 重新生成参数", 400, {
        error: "缺少 transition 重新生成参数",
      })
    }

    const job = await createLayerDemoJob({
      sessionId,
      type: "transition_video",
      targetNodeId: childNode.id,
      targetHotspotId: hotspot.id,
      parentNodeId: parentNode.id,
      progress: {
        stage: "queued",
        message: "转场动画重新生成排队中",
      },
    })
    try {
      await assertLayerDemoCreditsAvailable({
        userId: user.id,
        jobType: "transition_video",
        message: "余额不足，生成转场视频需要 50 credits",
      })
      await prepareLayerDemoJobBilling({
        userId: user.id,
        sessionId,
        jobId: job.id,
        jobType: "transition_video",
      })
    } catch (error) {
      await markLayerDemoJobFailed({
        sessionId,
        jobId: job.id,
        code: "transition_billing_failed",
        message: error instanceof Error ? error.message : "转场扣费失败",
      }).catch(() => undefined)
      throw error
    }

    after(async () => {
      await runLayerDemoTransitionJob({
        userId: user.id,
        sessionId,
        jobId: job.id,
        parentNodeId: parentNode.id,
        childNodeId: childNode.id,
        hotspotId: hotspot.id,
        options: {
          generateTransition: true,
          trackTransition: true,
          forceRegenerateTransition: true,
        },
      })
      await syncLayerDemoHistoryFromSession({ sessionId }).catch((error) => {
        console.warn("[layer-demo] history transition regenerate sync failed:", {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    })

    return ok<LayerDemoRegenerateResponse>(
      {
        session,
        childNode,
        job,
        jobs: {
          transitionJobId: job.id,
        },
        ready: false,
        cached: {
          childNode: true,
          transition: false,
          trackSet: false,
        },
      },
      { status: 202 },
    )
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
