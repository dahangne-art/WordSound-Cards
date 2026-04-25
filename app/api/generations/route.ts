import { z } from "zod"
import { after } from "next/server"

import {
  IMAGE_ASPECT_RATIO_VALUES,
  IMAGE_PROVIDER_VALUES,
} from "@/types/generator"
import { requireUser } from "@/src/server/auth/session"
import {
  createGeneration,
  listGenerationsByUser,
  processGeneration,
  serializeGenerationRecord,
} from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const createSchema = z.object({
  topic: z.string().trim().min(1),
  style: z.enum(["scene", "cross-section", "cartoon"]),
  requestId: z.string().trim().min(6),
  provider: z.enum(IMAGE_PROVIDER_VALUES).optional(),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIO_VALUES).optional(),
})

function isClientAbortError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  const maybeCodeValue = (error as unknown as { code?: unknown }).code
  const maybeCode = typeof maybeCodeValue === "string" ? maybeCodeValue : null

  return error.message === "aborted" || maybeCode === "ECONNRESET"
}

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    const body = createSchema.parse(await request.json())
    const { record, shouldProcess } = await createGeneration({
      userId: user.id,
      topic: body.topic,
      style: body.style,
      requestId: body.requestId,
      provider: body.provider,
      aspectRatio: body.aspectRatio,
    })

    if (shouldProcess) {
      after(async () => {
        try {
          await processGeneration(record.id)
        } catch (error) {
          console.error("[api/generations] background process failed:", error)
        }
      })
    }

    return ok({
      generation: serializeGenerationRecord(record),
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("请求参数不合法", 400)
    }

    if (error instanceof Error) {
      if (
        error.message === "UNAUTHORIZED" ||
        error.message === "FORBIDDEN" ||
        error.message === "ACCOUNT_DISABLED"
      ) {
        return errorToResponse(error)
      }

      if (
        error.message.includes("余额不足") ||
        error.message === "请输入场景或主题"
      ) {
        return fail(error.message, 400)
      }
    }

    if (isClientAbortError(error)) {
      console.warn("[api/generations] request aborted by client")
      return new Response(null, { status: 499 })
    }

    console.error("[api/generations] create failed:", error)
    return fail("生成失败，请稍后重试", 500)
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const page = Number(searchParams.get("page") || "1")
    const pageSize = Number(searchParams.get("pageSize") || "20")
    const rows = await listGenerationsByUser(user.id, page, pageSize)

    return ok(
      {
        generations: rows.map((record) => serializeGenerationRecord(record)),
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
