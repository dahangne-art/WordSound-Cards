import { after } from "next/server"

import { requireUser } from "@/src/server/auth/session"
import { getGenerationByNo } from "@/src/server/services/generation-service"
import {
  buildGenerationInteractiveMapsForRecords,
  collectGenerationInteractiveMapBuildRecordIds,
} from "@/src/server/services/generation-interactive-map-service"
import { serializeUserGenerationDetail } from "@/src/server/services/generation-response-serializers"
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
    const interactiveMapRecordIds = collectGenerationInteractiveMapBuildRecordIds(
      [record],
      { limit: 1 },
    )

    if (interactiveMapRecordIds.length > 0) {
      after(async () => {
        try {
          await buildGenerationInteractiveMapsForRecords(interactiveMapRecordIds)
        } catch (error) {
          console.warn("[api/generation] interactive map backfill failed:", {
            generationNo,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })
    }

    return ok(
      {
        generation: serializeUserGenerationDetail(record),
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
