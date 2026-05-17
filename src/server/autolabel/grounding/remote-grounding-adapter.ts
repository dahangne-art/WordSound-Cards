import "server-only"

import type { AutoLabelConfig, GroundingAdapter } from "@/src/server/autolabel/autolabel-types"
import { normalizeBox } from "@/src/server/autolabel/bbox-fusion"
import type { LayerDemoBox } from "@/types/layer-demo"

function parseBox(value: unknown): LayerDemoBox | null {
  if (!value || typeof value !== "object") return null
  const record = value as Partial<Record<keyof LayerDemoBox, unknown>>
  if (
    typeof record.x !== "number" ||
    typeof record.y !== "number" ||
    typeof record.w !== "number" ||
    typeof record.h !== "number"
  ) {
    return null
  }
  return normalizeBox({
    x: record.x,
    y: record.y,
    w: record.w,
    h: record.h,
  })
}

export function createRemoteGroundingAdapter(config: AutoLabelConfig): GroundingAdapter {
  return {
    id: "remote_grounding",
    kind: "grounding",
    async isAvailable() {
      return Boolean(config.remoteGroundingUrl)
    },
    async detect(input) {
      if (!config.remoteGroundingUrl) return []
      const response = await fetch(config.remoteGroundingUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(config.remoteGroundingApiKey
            ? { Authorization: `Bearer ${config.remoteGroundingApiKey}` }
            : {}),
        },
        body: JSON.stringify({
          imageUrl: input.imageUrl,
          objects: [
            {
              id: input.hotspot.id,
              phrase: input.phrase.primary,
              fallbackBox: input.hotspot.bbox,
            },
          ],
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      })
      if (!response.ok) return []
      const data = (await response.json().catch(() => null)) as
        | {
            results?: Array<{
              bbox?: unknown
              confidence?: unknown
            }>
          }
        | null
      const first = data?.results?.[0]
      if (!first || !first.bbox || typeof first.confidence !== "number") return []
      const bbox = parseBox(first.bbox)
      if (!bbox) return []
      return [
        {
          phrase: input.phrase.primary,
          bbox,
          confidence: first.confidence,
          source: "remote_grounding",
          rawLabel: input.hotspot.label,
        },
      ]
    },
  }
}
