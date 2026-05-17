import { after } from "next/server"

import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import {
  retryLayerDemoJob,
  runLayerDemoJob,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import { syncLayerDemoHistoryFromSession } from "@/src/server/services/layer-demo-history-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import type { LayerDemoTaskRetryRequest, LayerDemoTaskRetryResponse } from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<LayerDemoTaskRetryRequest>
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
    const jobId = typeof body.jobId === "string" ? body.jobId : ""
    const { ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }
    const result = await retryLayerDemoJob({
      sessionId,
      jobId,
    })
    after(async () => {
      await runLayerDemoJob({
        sessionId,
        jobId: result.retryJobId,
      }).catch((error) => {
        console.warn("[layer-demo] retry job run failed:", {
          sessionId,
          jobId: result.retryJobId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
      await syncLayerDemoHistoryFromSession({
        sessionId,
      }).catch(() => undefined)
    })
    return ok<LayerDemoTaskRetryResponse>(result)
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(error)
    }
    const response = toLayerDemoAsyncWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
