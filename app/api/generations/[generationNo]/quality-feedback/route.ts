import { after } from "next/server"
import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import { submitGenerationQualityFeedback } from "@/src/server/services/generation-feedback-service"
import { processGeneration } from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z.object({
  problemType: z.enum([
    "label_error",
    "spelling_error",
    "translation_error",
    "scene_mismatch",
    "layout_issue",
    "other",
  ]),
  problemNote: z.string().trim().max(1000).optional().nullable(),
  requestId: z.string().trim().min(6).max(128),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  try {
    const user = await requireUser()
    const { generationNo } = await context.params
    const body = schema.parse(await request.json())

    const { publicResult, backgroundGenerationId } =
      await submitGenerationQualityFeedback({
        userId: user.id,
        generationNo,
        problemType: body.problemType,
        problemNote: body.problemNote,
        requestId: body.requestId,
      })

    if (backgroundGenerationId && publicResult.nextAction === "regenerating") {
      after(async () => {
        try {
          await processGeneration(backgroundGenerationId)
        } catch (error) {
          console.error("[api/generation-quality-feedback] process failed:", {
            generationNo: publicResult.generation?.generationNo,
            error,
          })
        }
      })
    }

    return ok(publicResult)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400)
    }

    if (error instanceof Error) {
      if (error.message === "生成记录不存在") {
        return fail(error.message, 404)
      }
      if (
        error.message === "只有已完成图片可以反馈有误" ||
        error.message === "该反馈已关闭" ||
        error.message === "请求参数不合法"
      ) {
        return fail(error.message, 400)
      }
    }

    return errorToResponse(error)
  }
}
