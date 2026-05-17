import { after } from "next/server"

import { requireUser } from "@/src/server/auth/session"
import { prepareLayerDemoJobBilling } from "@/src/server/services/layer-demo-billing-service"
import { fail, ok } from "@/src/server/utils/http"
import {
  createLayerDemoSessionAsync,
  runLayerDemoRootJob,
  toLayerDemoAsyncWorkflowErrorResponse,
} from "@/src/server/services/layer-demo-async-workflow"
import { createLayerDemoHistoryRecord } from "@/src/server/services/layer-demo-history-service"
import { markLayerDemoJobFailed } from "@/src/server/services/layer-demo-job-store"
import { errorToResponse } from "@/src/server/utils/error-response"
import type {
  LayerDemoSessionCreateRequest,
  LayerDemoSessionCreateResponse,
} from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json().catch(() => ({}))) as Partial<LayerDemoSessionCreateRequest>
    const result = await createLayerDemoSessionAsync({
      prompt: body.prompt,
      generationSettings: body.generationSettings,
    })
    try {
      await prepareLayerDemoJobBilling({
        userId: user.id,
        sessionId: result.sessionId,
        jobId: result.rootJobId,
        jobType: "root_image",
      })
    } catch (error) {
      await markLayerDemoJobFailed({
        sessionId: result.sessionId,
        jobId: result.rootJobId,
        code: "billing_failed",
        message: error instanceof Error ? error.message : "扣费失败",
      }).catch(() => undefined)
      throw error
    }
    await createLayerDemoHistoryRecord({
      userId: user.id,
      sessionId: result.sessionId,
      prompt: result.prompt,
      rootNodeId: result.rootNodeId,
      maxDepth: result.session?.maxDepth ?? 3,
    }).catch((error) => {
      console.warn("[layer-demo] history create failed:", {
        sessionId: result.sessionId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
    after(async () => {
      await runLayerDemoRootJob({
        userId: user.id,
        sessionId: result.sessionId,
        jobId: result.rootJobId,
        prompt: result.prompt,
        rootNodeId: result.rootNodeId,
      })
    })
    return ok<LayerDemoSessionCreateResponse>(result, { status: 202 })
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
