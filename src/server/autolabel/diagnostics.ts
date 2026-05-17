import "server-only"

import type { AutoLabelConfig } from "@/src/server/autolabel/autolabel-types"
import type { LayerDemoAutoLabelDiagnostics, LayerDemoHotspot } from "@/types/layer-demo"

export function buildDisabledAutoLabelDiagnostics(input: {
  config: AutoLabelConfig
  hotspotCount: number
  durationMs: number
  warnings?: string[]
}): LayerDemoAutoLabelDiagnostics {
  return {
    enabled: false,
    mode: input.config.mode,
    groundingProvider: "disabled",
    segmentationProvider: "disabled",
    requestedHotspotCount: input.hotspotCount,
    groundedCount: 0,
    maskCount: 0,
    fallbackCount: input.hotspotCount,
    totalDurationMs: input.durationMs,
    warnings: input.warnings ?? [],
  }
}

export function buildAutoLabelDiagnostics(input: {
  config: AutoLabelConfig
  hotspots: LayerDemoHotspot[]
  groundingProvider: string
  segmentationProvider: string
  durationMs: number
  warnings: string[]
}): LayerDemoAutoLabelDiagnostics {
  const maskCount = input.hotspots.filter(
    (hotspot) => hotspot.status === "mask_generated" && hotspot.mask,
  ).length
  const groundedCount = input.hotspots.filter((hotspot) => hotspot.grounding).length
  return {
    enabled: input.config.enabled,
    mode: input.config.mode,
    groundingProvider: input.groundingProvider,
    segmentationProvider: input.segmentationProvider,
    requestedHotspotCount: input.hotspots.length,
    groundedCount,
    maskCount,
    fallbackCount: input.hotspots.length - maskCount,
    totalDurationMs: input.durationMs,
    warnings: input.warnings,
  }
}
