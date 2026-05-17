import { createMobileSamLocalAdapter } from "@/src/server/autolabel/segmentation/mobile-sam-local-adapter"
import { createRemoteSamAdapter } from "@/src/server/autolabel/segmentation/remote-sam-adapter"
import { createSamLocalAdapter } from "@/src/server/autolabel/segmentation/sam-local-adapter"
import { createSam2LocalAdapter } from "@/src/server/autolabel/segmentation/sam2-local-adapter"
import type {
  AutoLabelConfig,
  AutoLabelModelAvailability,
  SegmentationAdapter,
  SegmentationInput,
  SegmentationMask,
} from "@/src/server/autolabel/autolabel-types"

export type {
  AutoLabelConfig,
  AutoLabelModelAvailability,
  SegmentationAdapter,
  SegmentationInput,
  SegmentationMask,
} from "@/src/server/autolabel/autolabel-types"

export function createSegmentationAdapterForModel(
  model: AutoLabelModelAvailability,
  config: AutoLabelConfig,
): SegmentationAdapter {
  if (model.id === "remote_sam") return createRemoteSamAdapter(config)
  if (model.id === "mobile_sam") return createMobileSamLocalAdapter()
  if (model.id === "sam2_hiera_tiny") return createSam2LocalAdapter()
  return createSamLocalAdapter()
}
