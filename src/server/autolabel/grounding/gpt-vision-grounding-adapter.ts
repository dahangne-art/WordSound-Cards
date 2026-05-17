import "server-only"

import type { GroundingAdapter } from "@/src/server/autolabel/autolabel-types"

export function createGptVisionGroundingAdapter(): GroundingAdapter {
  return {
    id: "gpt_vision_bbox",
    kind: "grounding",
    async isAvailable() {
      return true
    },
    async detect(input) {
      return [
        {
          phrase: input.phrase.primary,
          bbox: input.hotspot.bbox,
          confidence: input.hotspot.confidence,
          source: "gpt_vision_bbox",
          rawLabel: input.hotspot.label,
        },
      ]
    },
  }
}
