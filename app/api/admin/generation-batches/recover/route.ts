import { requireAdmin } from "@/src/server/auth/session"
import { runGenerationBatchWorker } from "@/src/server/services/generation-batch-worker-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function POST() {
  try {
    await requireAdmin()
    const result = await runGenerationBatchWorker()
    return ok({ result })
  } catch (error) {
    return errorToResponse(error)
  }
}
