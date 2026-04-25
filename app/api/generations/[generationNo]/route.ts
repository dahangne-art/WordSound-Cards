import { requireUser } from "@/src/server/auth/session"
import {
  getGenerationByNo,
  sanitizeGenerationDetailPayload,
  serializeGenerationRecord,
} from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  try {
    const user = await requireUser()
    const { generationNo } = await context.params
    const record = await getGenerationByNo(generationNo, user.id)
    if (!record) {
      return fail("生成记录不存在", 404)
    }

    return ok(
      {
        generation: {
          ...serializeGenerationRecord(record),
          inputPayload: record.inputPayload,
          expandResult: record.expandResult,
          generateResult: sanitizeGenerationDetailPayload(record.generateResult),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
