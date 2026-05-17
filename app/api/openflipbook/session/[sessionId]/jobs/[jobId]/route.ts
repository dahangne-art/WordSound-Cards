import { fail, ok } from "@/src/server/utils/http"
import {
  getOpenFlipbookJobStatus,
  toOpenFlipbookWorkflowErrorResponse,
} from "@/src/server/openflipbook/workflow"
import type { OpenFlipbookJobStatusResponse } from "@/types/openflipbook"

export const dynamic = "force-dynamic"

export async function GET(
  _req: Request,
  context: { params: Promise<{ sessionId: string; jobId: string }> },
) {
  try {
    const { sessionId, jobId } = await context.params
    const result = await getOpenFlipbookJobStatus({ sessionId, jobId })
    return ok<OpenFlipbookJobStatusResponse>(result)
  } catch (error) {
    const response = toOpenFlipbookWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
