import { after } from "next/server"
import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import {
  createGenerationBatchExport,
  processGenerationBatchExport,
} from "@/src/server/services/generation-batch-export-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import type { GenerationBatchExportMode } from "@/types/generator"

const schema = z
  .object({
    mode: z.enum(["selected", "all_success"]).optional().default("selected"),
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
    const body = schema.parse(rawBody)
    const { exportRecord, shouldProcess } = await createGenerationBatchExport({
      batchNo,
      user,
      mode: (body?.mode ?? "selected") as GenerationBatchExportMode,
    })

    if (shouldProcess) {
      after(async () => {
        try {
          await processGenerationBatchExport(exportRecord.exportNo)
        } catch (error) {
          console.error("[api/generation-batches] export process failed:", {
            batchNo,
            exportNo: exportRecord.exportNo,
            error,
          })
        }
      })
    }

    return ok({ export: exportRecord })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400)
    }
    if (error instanceof Error) {
      if (error.message === "批次不存在") {
        return fail(error.message, 404)
      }
      if (error.message.includes("可导出")) {
        return fail(error.message, 400)
      }
    }

    return errorToResponse(error)
  }
}
