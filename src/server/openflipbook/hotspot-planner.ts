import "server-only"

import type { OpenFlipbookNode } from "@/types/openflipbook"

export function summarizeOpenFlipbookHotspots(node: OpenFlipbookNode) {
  return node.hotspots.map((hotspot) => ({
    id: hotspot.id,
    label: hotspot.label,
    zhLabel: hotspot.zhLabel,
    bbox: hotspot.bbox,
    clickableScore: hotspot.clickableScore ?? hotspot.confidence,
    canDrillDown: hotspot.canDrillDown ?? true,
    detailPagePromptHint: hotspot.detailPagePromptHint ?? hotspot.nextPrompt,
    status: hotspot.status,
    hasMask: Boolean(hotspot.mask),
  }))
}
