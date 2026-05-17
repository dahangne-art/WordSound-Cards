import { fail, ok } from "@/src/server/utils/http"
import {
  createOpenFlipbookSessionWorkflow,
  toOpenFlipbookWorkflowErrorResponse,
} from "@/src/server/openflipbook/workflow"
import type {
  OpenFlipbookSessionCreateRequest,
  OpenFlipbookSessionCreateResponse,
} from "@/types/openflipbook"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<OpenFlipbookSessionCreateRequest>
    const result = await createOpenFlipbookSessionWorkflow(body)
    return ok<OpenFlipbookSessionCreateResponse>(result)
  } catch (error) {
    const response = toOpenFlipbookWorkflowErrorResponse(error)
    return fail(response.message, response.status, { error: response.message })
  }
}
