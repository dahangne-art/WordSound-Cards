import { fail, ok } from "@/src/server/utils/http"
import {
  retryOpenFlipbookJob,
  toOpenFlipbookWorkflowErrorResponse,
} from "@/src/server/openflipbook/workflow"
import type { OpenFlipbookJobRetryResponse } from "@/types/openflipbook"

export const dynamic = "force-dynamic"

export async function POST(
  _req: Request,
  context: { params: Promise<{ sessionId: string; jobId: string }> },
) {
  try {
    const { sessionId, jobId } = await context.params
    const result = await retryOpenFlipbookJob({ sessionId, jobId })
    return ok<OpenFlipbookJobRetryResponse>(result)
  } catch (error) {
    const response = toOpenFlipbookWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
