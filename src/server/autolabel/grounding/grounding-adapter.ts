import { createFlorence2Adapter } from "@/src/server/autolabel/grounding/florence2-adapter"
import { createGptVisionGroundingAdapter } from "@/src/server/autolabel/grounding/gpt-vision-grounding-adapter"
import { createGroundingDinoAdapter } from "@/src/server/autolabel/grounding/grounding-dino-adapter"
import { createRemoteGroundingAdapter } from "@/src/server/autolabel/grounding/remote-grounding-adapter"
import type {
  AutoLabelConfig,
  AutoLabelModelAvailability,
  GroundingAdapter,
  GroundingCandidate,
  GroundingInput,
} from "@/src/server/autolabel/autolabel-types"

export type {
  AutoLabelConfig,
  AutoLabelModelAvailability,
  GroundingAdapter,
  GroundingCandidate,
  GroundingInput,
} from "@/src/server/autolabel/autolabel-types"

export function createGroundingAdapterForModel(
  model: AutoLabelModelAvailability | null,
  config: AutoLabelConfig,
): GroundingAdapter {
  if (model?.id === "grounding_dino_swin_t") return createGroundingDinoAdapter()
  if (model?.id === "florence2_base") return createFlorence2Adapter()
  if (model?.id === "remote_grounding") return createRemoteGroundingAdapter(config)
  return createGptVisionGroundingAdapter()
}
