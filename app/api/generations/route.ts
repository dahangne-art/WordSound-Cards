import { z } from "zod"
import { after } from "next/server"

import {
  IMAGE_ASPECT_RATIO_VALUES,
  IMAGE_PROVIDER_VALUES,
} from "@/types/generator"
import { requireUser } from "@/src/server/auth/session"
import {
  createGeneration,
  createGenerationVariants,
  listGenerationsByUser,
  listGenerationVariantGroupsByUser,
  processGeneration,
  processGenerationVariantGroup,
} from "@/src/server/services/generation-service"
import {
  buildGenerationInteractiveMapsForRecords,
  collectGenerationInteractiveMapBuildRecordIds,
} from "@/src/server/services/generation-interactive-map-service"
import { serializeUserGeneration } from "@/src/server/services/generation-response-serializers"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"
import type { GenerationVariantCount } from "@/lib/packages"

const createSchema = z.object({
  topic: z.string().trim().min(1),
  style: z.enum(["scene", "cross-section", "cartoon"]),
  requestId: z.string().trim().min(6).max(64),
  provider: z.enum(IMAGE_PROVIDER_VALUES).optional(),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIO_VALUES).optional(),
  variantCount: z.coerce.number().int().min(1).max(4).optional().default(1),
  watermarkEnabled: z.boolean().optional(),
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
    const variantCount = body.variantCount as GenerationVariantCount

    if (variantCount > 1) {
      const { records, shouldProcessRecordIds, variantGroupNo } =
        await createGenerationVariants({
          userId: user.id,
          topic: body.topic,
          style: body.style,
          requestId: body.requestId,
          provider: body.provider,
          aspectRatio: body.aspectRatio,
          variantCount,
          watermarkEnabled: body.watermarkEnabled,
        })

      if (shouldProcessRecordIds.length > 0) {
        after(async () => {
          try {
            const groupNo = variantGroupNo ?? records[0]?.variantGroupNo
            if (groupNo) {
              await processGenerationVariantGroup({ variantGroupNo: groupNo })
              return
            }

            await Promise.all(
              shouldProcessRecordIds.map((recordId) => processGeneration(recordId)),
            )
          } catch (error) {
            console.error("[api/generations] background variant group failed:", {
              variantGroupNo,
              recordIds: shouldProcessRecordIds,
              error,
            })
          }
        })
      }

      const generations = records.map((record) => serializeUserGeneration(record))
      return ok({
        generation: generations[0],
        generations,
      })
    }

    const { record, shouldProcess } = await createGeneration({
      userId: user.id,
      topic: body.topic,
      style: body.style,
      requestId: body.requestId,
      provider: body.provider,
      aspectRatio: body.aspectRatio,
      watermarkEnabled: body.watermarkEnabled,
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
      generation: serializeUserGeneration(record),
      generations: [serializeUserGeneration(record)],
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
        error.message === "请输入场景或主题" ||
        error.message === "请求参数不合法" ||
        error.message === "生成任务已存在，请刷新后重试" ||
        error.message.includes("水印") ||
        error.message.includes("Logo") ||
        error.message.includes("VIP")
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
    const { page, pageSize } = parsePaginationParams(searchParams)
    const [rows, generationGroups] = await Promise.all([
      listGenerationsByUser(user.id, page, pageSize),
      listGenerationVariantGroupsByUser(user.id, page, pageSize),
    ])
    const interactiveMapRecordIds = collectGenerationInteractiveMapBuildRecordIds(
      rows.items,
    )

    if (interactiveMapRecordIds.length > 0) {
      after(async () => {
        try {
          await buildGenerationInteractiveMapsForRecords(interactiveMapRecordIds)
        } catch (error) {
          console.warn("[api/generations] interactive map backfill failed:", {
            recordIds: interactiveMapRecordIds,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })
    }

    return ok(
      {
        generations: rows.items.map((record) => serializeUserGeneration(record)),
        generationGroups: generationGroups.items,
        generationsPagination: rows.pagination,
        generationGroupsPagination: generationGroups.pagination,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
