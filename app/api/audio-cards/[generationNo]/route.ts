import { after } from "next/server"

import {
  getPublicAudioCardByNo,
  rebuildPublicAudioCardInteractiveMap,
} from "@/src/server/services/audio-card-public-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"
import type { PublicAudioCardPayload } from "@/types/generator"

function shouldCacheAudioCardResponse(audioCard: PublicAudioCardPayload) {
  return (
    audioCard.status === "success" &&
    audioCard.interactiveMapStatus !== "processing" &&
    Boolean(audioCard.interactiveMap?.words?.length)
  )
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  try {
    const { generationNo } = await context.params
    const result = await getPublicAudioCardByNo(generationNo)

    if (result.status === "not_found") {
      return fail("词卡不存在", 404)
    }

    if (result.rebuildInteractiveMap) {
      const rebuildInput = result.rebuildInteractiveMap
      after(async () => {
        try {
          await rebuildPublicAudioCardInteractiveMap(rebuildInput)
        } catch (error) {
          console.warn("[audio-card] interactive map rebuild failed:", {
            generationNo: rebuildInput.generationNo,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })
    }

    return ok(
      {
        audioCard: result.audioCard,
      },
      {
        headers: {
          "Cache-Control": shouldCacheAudioCardResponse(result.audioCard)
            ? "public, max-age=60, stale-while-revalidate=300"
            : "no-store",
        },
      },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
