import "server-only"

import type { OpenFlipbookNode } from "@/types/openflipbook"

export function summarizeOpenFlipbookMasks(node: OpenFlipbookNode) {
  const total = node.hotspots.length
  const ready = node.hotspots.filter((hotspot) => Boolean(hotspot.mask)).length
  return {
    provider: node.diagnostics.autoLabel?.segmentationProvider ?? "bbox_fallback",
    total,
    ready,
    failed: Math.max(0, total - ready),
    fallback: node.hotspots.filter((hotspot) => !hotspot.mask).length,
  }
}
