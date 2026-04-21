import { requireUser } from "@/src/server/auth/session"
import { getGenerationByNo } from "@/src/server/services/generation-service"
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

    return ok({
      generation: {
        id: String(record.id),
        generationNo: record.generationNo,
        topic: record.topic,
        style: record.style,
        provider: record.provider,
        imageUrl: record.imageUrl,
        cost: record.costCredits,
        status: record.status,
        errorMessage: record.errorMessage,
        inputPayload: record.inputPayload,
        expandResult: record.expandResult,
        generateResult: record.generateResult,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
