import { requireUser } from "@/src/server/auth/session"
import {
  getLayerDemoHistorySessionForUser,
  syncLayerDemoHistoryFromSession,
} from "@/src/server/services/layer-demo-history-service"
import { getLayerDemoBudgetSnapshot } from "@/src/server/services/layer-demo-budget-service"
import {
  listRetryableFailedJobs,
  readLayerDemoJobs,
  summarizeLayerDemoEnhancementJobs,
} from "@/src/server/services/layer-demo-job-store"
import { deriveLayerDemoSessionState } from "@/src/server/services/layer-demo-status-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireUser()
    const { sessionId } = await context.params
    const result = await getLayerDemoHistorySessionForUser({
      userId: user.id,
      sessionId,
    })
    if (!result) {
      return fail("互动图解书历史不存在", 404)
    }

    await syncLayerDemoHistoryFromSession({ sessionId }).catch(() => undefined)
    const jobs = await readLayerDemoJobs(sessionId)
    const derived = deriveLayerDemoSessionState({
      session: result.session,
      jobs,
    })
    const budget = getLayerDemoBudgetSnapshot({
      session: derived.session,
      jobs,
    })
    return ok(
      {
        record: result.record,
        session: {
          ...derived.session,
          budget,
        },
        jobs,
        budget,
        enhancementSummary: derived.enhancementSummary,
        retryableFailedJobs: derived.retryableFailedJobs,
        statusSnapshot:
          derived.session.statusSnapshot ?? result.record.statusSnapshot ?? undefined,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
