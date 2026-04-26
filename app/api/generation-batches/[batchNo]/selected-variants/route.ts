import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { updateGenerationBatchSelectedVariant } from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z.object({
  batchIndex: z.coerce.number().int().min(1),
  generationNo: z.string().trim().min(1),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ batchNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo } = await context.params
    const body = schema.parse(await request.json())
    const batch = await updateGenerationBatchSelectedVariant({
      batchNo,
      userId: user.id,
      batchIndex: body.batchIndex,
      generationNo: body.generationNo,
    })

    return ok({ batch })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400)
    }
    if (error instanceof Error) {
      if (error.message === "批次不存在" || error.message === "候选图不存在") {
        return fail(error.message, 404)
      }
      if (error.message === "只能选择已完成的候选图") {
        return fail(error.message, 400)
      }
    }

    return errorToResponse(error)
  }
}
