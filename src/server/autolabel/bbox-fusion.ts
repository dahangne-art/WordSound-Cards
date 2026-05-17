import "server-only"

import type { LayerDemoBox } from "@/types/layer-demo"

export function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

export function normalizeBox(box: LayerDemoBox): LayerDemoBox | null {
  const x = clamp01(box.x)
  const y = clamp01(box.y)
  const w = clamp01(box.w)
  const h = clamp01(box.h)
  if (w <= 0 || h <= 0) return null

  return {
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
  }
}

export function boxArea(box: LayerDemoBox) {
  return box.w * box.h
}

export function boxIou(a: LayerDemoBox, b: LayerDemoBox) {
  const left = Math.max(a.x, b.x)
  const top = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.w, b.x + b.w)
  const bottom = Math.min(a.y + a.h, b.y + b.h)
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const intersection = width * height
  if (intersection <= 0) return 0
  return intersection / (boxArea(a) + boxArea(b) - intersection)
}

export function fuseBoxes(input: {
  visionBox: LayerDemoBox
  groundingBox?: LayerDemoBox | null
  groundingConfidence?: number
  minConfidence: number
  minArea?: number
  maxArea?: number
}) {
  const warnings: string[] = []
  const visionBox = normalizeBox(input.visionBox) ?? input.visionBox
  const groundingBox = input.groundingBox ? normalizeBox(input.groundingBox) : null
  if (!groundingBox) {
    return {
      box: visionBox,
      source: "vision" as const,
      warnings,
    }
  }

  const confidence = input.groundingConfidence ?? 0
  const area = boxArea(groundingBox)
  const minArea = input.minArea ?? 0.002
  const maxArea = input.maxArea ?? 0.35
  if (confidence < input.minConfidence) {
    warnings.push("grounding_low_confidence")
    return { box: visionBox, source: "vision" as const, warnings }
  }
  if (area < minArea) {
    warnings.push("grounding_box_too_small")
    return { box: visionBox, source: "vision" as const, warnings }
  }
  if (area > maxArea) {
    warnings.push("grounding_box_too_large")
    return { box: visionBox, source: "vision" as const, warnings }
  }

  const iou = boxIou(visionBox, groundingBox)
  if (iou >= 0.2) {
    return { box: groundingBox, source: "grounding" as const, warnings }
  }

  if (confidence >= 0.7) {
    warnings.push("grounding_low_iou_high_confidence")
    return { box: groundingBox, source: "grounding" as const, warnings }
  }

  warnings.push("grounding_low_iou")
  return { box: visionBox, source: "vision" as const, warnings }
}
