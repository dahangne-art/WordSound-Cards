import { after } from "next/server"

import { fail, ok } from "@/src/server/utils/http"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import { planNextLayerDemoGenerationJobs } from "@/src/server/services/layer-demo-generation-planner"
import { runLayerDemoJob } from "@/src/server/services/layer-demo-async-workflow"
import { syncLayerDemoHistoryFromSession } from "@/src/server/services/layer-demo-history-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import type {
  LayerDemoSessionContinueRequest,
  LayerDemoSessionContinueResponse,
} from "@/types/layer-demo"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<
      LayerDemoSessionContinueRequest
    >
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
    const { user, ownedSession } = await requireLayerDemoSessionOwner(sessionId)
    if (!ownedSession) {
      return fail("互动图解书不存在", 404, { error: "互动图解书不存在" })
    }
    const result = await planNextLayerDemoGenerationJobs({
      userId: user.id,
      sessionId,
      trigger: "manual_continue",
      budgetCapCredits: body.budgetCapCredits,
    })
    after(async () => {
      for (const job of result.createdJobs) {
        await runLayerDemoJob({
          sessionId,
          jobId: job.id,
        }).catch((error) => {
          console.warn("[layer-demo] continue job run failed:", {
            sessionId,
            jobId: job.id,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      }
      await syncLayerDemoHistoryFromSession({ sessionId }).catch(() => undefined)
    })
    return ok<LayerDemoSessionContinueResponse>(result)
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
    return errorToResponse(error)
  }
}
