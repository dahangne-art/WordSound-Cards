import { fail, ok } from "@/src/server/utils/http"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import {
  getLayerDemoJobStatus,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import { getLayerDemoBudgetSnapshot } from "@/src/server/services/layer-demo-budget-service"
import { readLayerDemoJobs } from "@/src/server/services/layer-demo-job-store"
import { deriveLayerDemoSessionState } from "@/src/server/services/layer-demo-status-service"
import {
  readLayerDemoSession,
  toLayerDemoSessionErrorResponse,
} from "@/src/server/services/layer-demo-session-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type { LayerDemoTaskStatusResponse } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const sessionId = url.searchParams.get("sessionId") ?? ""
    const jobId = url.searchParams.get("jobId") ?? ""
    const transitionId = url.searchParams.get("transitionId") ?? ""
    const { ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }
    if (jobId) {
      const status = await getLayerDemoJobStatus({
        sessionId,
        jobId,
      })
      return ok<LayerDemoTaskStatusResponse>(status)
    }
    const [rawSession, jobs] = await Promise.all([
      readLayerDemoSession(sessionId),
      readLayerDemoJobs(sessionId),
    ])
    const derived = deriveLayerDemoSessionState({
      session: rawSession,
      jobs,
    })
    const session = derived.session
    const transition = transitionId ? session.transitions[transitionId] : undefined
    const trackSet = transitionId ? session.tracks[transitionId] : undefined
    const currentNode = session.nodes[session.currentNodeId]
    const sessionReady = Boolean(currentNode?.imageUrl)
    const ready =
      transitionId
        ? Boolean(transition) &&
          (transition?.status === "ready" || transition?.status === "failed") &&
          (Boolean(trackSet) || transition?.provider === "fallback_css")
        : sessionReady

    return ok<LayerDemoTaskStatusResponse>({
      ...(sessionReady ? { session } : {}),
      jobs,
      budget: getLayerDemoBudgetSnapshot({
        session,
        jobs,
      }),
      enhancementSummary: derived.enhancementSummary,
      retryableFailedJobs: derived.retryableFailedJobs,
      ...(transition ? { transition } : {}),
      ...(trackSet ? { trackSet } : {}),
      ready,
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(error)
    }
    const response =
      toLayerDemoSessionErrorResponse(error) ??
      toLayerDemoAsyncWorkflowErrorResponse(error) ?? {
        message: "任务状态读取失败",
        status: 500,
      }
    return fail(response.message, response.status, { error: response.message })
  }
}
