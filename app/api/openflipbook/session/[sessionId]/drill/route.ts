import { fail, ok } from "@/src/server/utils/http"
import {
  drillOpenFlipbookWorkflow,
  toOpenFlipbookWorkflowErrorResponse,
} from "@/src/server/openflipbook/workflow"
import type {
  OpenFlipbookDrillRequest,
  OpenFlipbookDrillResponse,
} from "@/types/openflipbook"

export const dynamic = "force-dynamic"

export async function POST(
  req: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await context.params
    const body = (await req.json().catch(() => ({}))) as Partial<OpenFlipbookDrillRequest>
    const result = await drillOpenFlipbookWorkflow({ sessionId, body })
    return ok<OpenFlipbookDrillResponse>(result)
  } catch (error) {
    const response = toOpenFlipbookWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
