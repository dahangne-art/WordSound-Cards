import "server-only"

import type { AutoLabelConfig, MaskQuality } from "@/src/server/autolabel/autolabel-types"
import { boxIou } from "@/src/server/autolabel/bbox-fusion"
import type { LayerDemoBox } from "@/types/layer-demo"

export function evaluateMaskQuality(input: {
  areaRatio: number
  maskBox?: LayerDemoBox
  groundingBox?: LayerDemoBox
  componentCount?: number
  bboxCoverage?: number
  edgeTouchRatio?: number
  config: AutoLabelConfig
}): MaskQuality {
  const componentCount = input.componentCount ?? 1
  const bboxCoverage = input.bboxCoverage ?? 1
  const edgeTouchRatio = input.edgeTouchRatio ?? 0
  const base = {
    areaRatio: input.areaRatio,
    bboxCoverage,
    edgeTouchRatio,
    componentCount,
  }

  if (input.areaRatio < input.config.segmentationMinAreaRatio) {
    return {
      ...base,
      accepted: false,
      rejectionReason: "mask_too_small",
    }
  }
  if (input.areaRatio > input.config.segmentationMaxAreaRatio) {
    return {
      ...base,
      accepted: false,
      rejectionReason: "mask_too_large",
    }
  }
  if (componentCount > 6) {
    return {
      ...base,
      accepted: false,
      rejectionReason: "mask_too_fragmented",
    }
  }
  if (bboxCoverage < 0.35) {
    return {
      ...base,
      accepted: false,
      rejectionReason: "mask_low_bbox_coverage",
    }
  }
  if (input.maskBox && input.groundingBox && boxIou(input.maskBox, input.groundingBox) < 0.08) {
    return {
      ...base,
      accepted: false,
      rejectionReason: "mask_bbox_drift",
    }
  }

  return {
    ...base,
    accepted: true,
  }
}
