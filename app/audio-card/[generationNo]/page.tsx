import type { Metadata } from "next"
import { after } from "next/server"
import { Suspense } from "react"

import { AudioCardPageClient } from "@/app/audio-card/[generationNo]/page-client"
import {
  getPublicAudioCardByNo,
  rebuildPublicAudioCardInteractiveMap,
} from "@/src/server/services/audio-card-public-service"
import type { PublicAudioCardPayload } from "@/types/generator"

export const metadata: Metadata = {
  title: "音频词卡 | 词卡工坊",
  robots: {
    index: false,
    follow: false,
  },
}

async function getInitialAudioCard(
  generationNo: string,
): Promise<{
  audioCard: PublicAudioCardPayload | null
  error: string | null
}> {
  try {
    const result = await getPublicAudioCardByNo(generationNo)

    if (result.status === "not_found") {
      return {
        audioCard: null,
        error: "词卡不存在",
      }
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

    return {
      audioCard: result.audioCard,
      error: null,
    }
  } catch (error) {
    return {
      audioCard: null,
      error: error instanceof Error ? error.message : "词卡打开失败",
    }
  }
}

export default async function AudioCardPage({
  params,
}: {
  params: Promise<{ generationNo: string }>
}) {
  const { generationNo } = await params
  const initialState = await getInitialAudioCard(generationNo)

  return (
    <Suspense fallback={null}>
      <AudioCardPageClient
        generationNo={generationNo}
        initialAudioCard={initialState.audioCard}
        initialError={initialState.error}
      />
    </Suspense>
  )
}
