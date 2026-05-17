import { fail, ok } from "@/src/server/utils/http"
import { readOpenFlipbookSession } from "@/src/server/openflipbook/session-store"
import { toOpenFlipbookWorkflowErrorResponse } from "@/src/server/openflipbook/workflow"
import type { OpenFlipbookSessionResponse } from "@/types/openflipbook"

export const dynamic = "force-dynamic"

export async function GET(
  _req: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await context.params
    const session = await readOpenFlipbookSession(sessionId)
    return ok<OpenFlipbookSessionResponse>({ session })
  } catch (error) {
    const response = toOpenFlipbookWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
