import { after } from "next/server"
import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import {
  processGenerationBatch,
  retryFailedGenerationBatchItems,
} from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const retrySchema = z
  .object({
    mode: z
      .enum([
        "retry_failed_variants",
        "retry_unavailable_topics",
        "failed_variants",
        "unavailable_topics",
      ])
      .optional()
      .default("retry_failed_variants"),
  })
  .optional()

export async function POST(
  request: Request,
  context: { params: Promise<{ batchNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo } = await context.params
    const rawBody = await request.json().catch(() => undefined)
    const body = retrySchema.parse(rawBody)
    const { batch, shouldProcess } = await retryFailedGenerationBatchItems({
      batchNo,
      userId: user.id,
      mode: body?.mode,
    })

    if (shouldProcess) {
      after(async () => {
        try {
          await processGenerationBatch(Number(batch.id))
        } catch (error) {
          console.error("[api/generation-batches] retry process failed:", {
            batchNo,
            error,
          })
        }
      })
    }

    return ok({ batch })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400)
    }
    if (error instanceof Error) {
      if (error.message === "批次不存在") {
        return fail(error.message, 404)
      }
      if (error.message === "余额不足") {
        return fail("余额不足，无法重新生成失败项", 400)
      }
    }

    return errorToResponse(error)
  }
}
