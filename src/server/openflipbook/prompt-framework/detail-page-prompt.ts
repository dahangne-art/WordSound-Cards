import "server-only"

import { sanitizeOpenFlipbookPromptText } from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookIntentPlan,
  OpenFlipbookNode,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function list(values: string[]) {
  return values.map((value) => `- ${value}`).join("\n")
}

function detailStrategy(input: {
  intentPlan: OpenFlipbookIntentPlan
  label: string
}) {
  if (input.intentPlan.intentType === "travel_map" || input.intentPlan.intentType === "city_guide") {
    return `Open ${input.label} into a complete destination or city-guide page with local activities, nearby details, and travel context.`
  }
  if (input.intentPlan.intentType === "object_explainer" || input.intentPlan.intentType === "product_showcase") {
    return `Open ${input.label} into a complete part/function page with structure, material, use, and 3-5 separable sub-details.`
  }
  if (input.intentPlan.intentType === "process_diagram") {
    return `Open ${input.label} into a complete step-detail page showing action, tools, inputs, outputs, and possible next steps.`
  }
  if (input.intentPlan.intentType === "story_scene") {
    return `Open ${input.label} into a complete story beat with character/action/prop detail, not a cropped close-up.`
  }
  if (input.intentPlan.intentType === "history_timeline") {
    return `Open ${input.label} into a complete event or artifact scene with people, place, period detail, and context.`
  }
  if (input.intentPlan.intentType === "science_explainer") {
    return `Open ${input.label} into a complete science detail page with structure, observable phenomenon, cause/effect, and scale.`
  }
  return `Open ${input.label} into a complete detail page that naturally expands the clicked subject.`
}

export function buildOpenFlipbookDetailImagePromptV2(input: {
  parentNode: OpenFlipbookNode
  hotspot: OpenFlipbookHotspot
  intentPlan: OpenFlipbookIntentPlan
  visualBrief: OpenFlipbookVisualBrief
}) {
  const overlay = input.hotspot.learningOverlay
  const nextTitle =
    overlay?.nextPageTitle ||
    input.hotspot.detail?.nextPageTitle ||
    `${input.hotspot.label} detail`
  const specificPrompt =
    sanitizeOpenFlipbookPromptText(
      input.hotspot.detailPagePrompt ||
        input.hotspot.nextPrompt ||
        `Create a complete illustrated detail page focused on ${input.hotspot.label}.`,
      360,
    )

  return [
    "Create the next page of an interactive OpenFlipbook.",
    "",
    "Parent topic:",
    sanitizeOpenFlipbookPromptText(input.parentNode.userPrompt, 180),
    "",
    `Parent intent type: ${input.intentPlan.intentType}`,
    "",
    "The user clicked:",
    `${input.hotspot.zhLabel} / ${input.hotspot.label}`,
    "",
    "Clicked subject context:",
    overlay?.contextNote || input.hotspot.contextNote || input.hotspot.reason || "",
    "",
    "Specific detail-page direction:",
    specificPrompt,
    detailStrategy({
      intentPlan: input.intentPlan,
      label: input.hotspot.label,
    }),
    "",
    "Generate a complete new 16:9 illustrated detail page, not a crop or zoom of the parent image.",
    "",
    "Visual continuity:",
    `- Art style: ${input.visualBrief.artStyle}`,
    `- Palette: ${input.visualBrief.palette.join(", ")}`,
    list(input.visualBrief.continuityRules),
    "",
    "Detail page goals:",
    list([
      `Make ${input.hotspot.label} the main visual anchor.`,
      "Show 3 to 5 separable sub-elements that can become the next layer's hotspots.",
      "Keep object boundaries clear for hover segmentation.",
      "Preserve enough breathing room around meaningful details.",
      "Make the page work as the exact end frame of a parent-to-child transition video.",
      "English learning content will be shown in the side panel; do not force an English vocabulary-card layout inside the image.",
    ]),
    "",
    "Avoid:",
    list([
      "cropping the parent image",
      "fake zoom composition",
      "old masks, red circles, cursor marks, bounding boxes",
      "app UI panels, buttons, watermarks",
      "dense tiny text",
      "unrelated new objects",
      "photorealism unless the user explicitly asked for it",
    ]),
    "",
    `Suggested page title concept: ${nextTitle}`,
    "Output one coherent PNG-style 16:9 image.",
  ]
    .filter(Boolean)
    .join("\n")
}
