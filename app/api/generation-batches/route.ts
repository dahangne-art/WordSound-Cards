import { after } from "next/server"
import { z } from "zod"

import {
  GENERATION_TYPE_VALUES,
  IMAGE_ASPECT_RATIO_VALUES,
  IMAGE_PROVIDER_VALUES,
  normalizeGenerationType,
} from "@/types/generator"
import { requireUser } from "@/src/server/auth/session"
import {
  createGenerationBatch,
  listGenerationBatchesByUser,
  processGenerationBatch,
} from "@/src/server/services/generation-batch-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"
import type { GenerationVariantCount } from "@/lib/packages"

const styleSchema = z.enum(["scene", "cross-section", "cartoon"])

const createBatchItemSchema = z.object({
  topic: z.string().trim().optional(),
  prompt: z.string().trim().optional(),
  generationType: z.enum(GENERATION_TYPE_VALUES).optional(),
  style: styleSchema.optional(),
  provider: z.enum(IMAGE_PROVIDER_VALUES).optional(),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIO_VALUES).optional(),
})

const createBatchSchema = z
  .object({
    generationType: z.enum(GENERATION_TYPE_VALUES).optional().default("vocab_card"),
    topics: z.array(z.string()).min(2).max(20).optional(),
    items: z.array(createBatchItemSchema).min(2).max(20).optional(),
    style: styleSchema,
    provider: z.enum(IMAGE_PROVIDER_VALUES).optional(),
    aspectRatio: z.enum(IMAGE_ASPECT_RATIO_VALUES).optional(),
    variantCount: z.coerce.number().int().min(1).max(4).optional().default(1),
    requestId: z.string().trim().min(6).max(48),
    watermarkEnabled: z.boolean().optional().default(false),
  })
  .superRefine((value, ctx) => {
    if (!value.items?.length && !value.topics?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "至少需要 2 个主题",
      })
      return
    }

    if (value.items?.length) {
      value.items.forEach((item, index) => {
        const itemType = value.generationType
        const hasPrompt = Boolean(item.prompt?.trim())
        const hasTopic = Boolean(item.topic?.trim())

        if (itemType === "image" && !hasPrompt && !hasTopic) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", index, "prompt"],
            message: "请输入图片提示词",
          })
        }
        if (itemType === "vocab_card" && !hasTopic) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", index, "topic"],
            message: "请输入主题",
          })
        }
      })
    }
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
    const body = createBatchSchema.parse(await request.json())
    const { batch, batchId, shouldProcess } = await createGenerationBatch({
      userId: user.id,
      topics: body.topics,
      items: body.items,
      style: body.style,
      provider: body.provider,
      aspectRatio: body.aspectRatio,
      variantCount: body.variantCount as GenerationVariantCount,
      requestId: body.requestId,
      watermarkEnabled: body.watermarkEnabled,
      generationType: body.generationType,
    })

    if (shouldProcess) {
      after(async () => {
        try {
          await processGenerationBatch(batchId)
        } catch (error) {
          console.error("[api/generation-batches] background process failed:", {
            batchNo: batch.batchNo,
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
      if (
        error.message === "UNAUTHORIZED" ||
        error.message === "FORBIDDEN" ||
        error.message === "ACCOUNT_DISABLED"
      ) {
        return errorToResponse(error)
      }

      if (
        error.message.includes("余额不足") ||
        error.message.includes("批量生成") ||
        error.message.includes("主题") ||
        error.message.includes("候选图") ||
        error.message.includes("水印") ||
        error.message.includes("Logo") ||
        error.message.includes("VIP")
      ) {
        return fail(error.message, 400)
      }
    }

    if (isClientAbortError(error)) {
      console.warn("[api/generation-batches] request aborted by client")
      return new Response(null, { status: 499 })
    }

    console.error("[api/generation-batches] create failed:", error)
    return fail("批量生成创建失败，请稍后重试", 500)
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams, {
      maxPageSize: 50,
    })
    const generationTypeParam =
      searchParams.get("generationType") ?? searchParams.get("type")
    const generationType =
      generationTypeParam === "image" || generationTypeParam === "vocab_card"
        ? normalizeGenerationType(generationTypeParam)
        : undefined
    const result = await listGenerationBatchesByUser({
      userId: user.id,
      page,
      pageSize,
      generationType,
    })

    return ok(
      { batches: result.items, pagination: result.pagination },
      {
        headers: {
          "Cache-Control": "private, max-age=15",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
