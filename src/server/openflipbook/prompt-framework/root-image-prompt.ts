import "server-only"

import { sanitizeOpenFlipbookPromptText } from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function listItems(items: Array<{ zhName: string; enName: string; category: string; reason: string }>) {
  return items
    .map((item, index) => `${index + 1}. ${item.zhName} / ${item.enName} (${item.category}) - ${item.reason}`)
    .join("\n")
}

function list(values: string[]) {
  return values.map((value) => `- ${value}`).join("\n")
}

export function buildOpenFlipbookRootImagePromptV2(input: {
  userPrompt: string
  intentPlan: OpenFlipbookIntentPlan
  contentPlan: OpenFlipbookContentPlan
  visualBrief: OpenFlipbookVisualBrief
}) {
  const userPrompt = sanitizeOpenFlipbookPromptText(input.userPrompt, 180)
  return [
    "Create a beautiful 16:9 illustrated OpenFlipbook root page.",
    "",
    "User topic:",
    userPrompt,
    "",
    `Intent type: ${input.intentPlan.intentType}`,
    `Audience: ${input.intentPlan.audience}`,
    "",
    "Primary content that should appear when relevant:",
    listItems(input.contentPlan.mustInclude),
    "",
    "Supporting atmosphere:",
    listItems(input.contentPlan.niceToHave),
    "",
    "Visual direction:",
    `- Art style: ${input.visualBrief.artStyle}`,
    `- Composition: ${input.visualBrief.composition}`,
    `- Palette: ${input.visualBrief.palette.join(", ")}`,
    "",
    "Layout rules:",
    list(input.visualBrief.layoutRules),
    "",
    "Interaction requirements:",
    "- This page will become an interactive hover/click flipbook.",
    "- Make meaningful elements visually clear, separated, and large enough for segmentation.",
    "- Keep clear boundaries and breathing room around primary subjects.",
    "- The image should first satisfy the user's visual intent; English learning metadata will be generated separately from visible objects.",
    ...input.visualBrief.interactionRules.map((rule) => `- ${rule}`),
    "",
    "Label policy:",
    input.visualBrief.labelPolicy,
    "",
    "Avoid:",
    list([...input.contentPlan.avoid, ...input.visualBrief.negativeRules]),
    "",
    "Important:",
    "- Do not make an English vocabulary card layout unless the user explicitly asked for one.",
    "- Do not add app UI, panels, buttons, cursor marks, bounding boxes, or watermarks.",
    "- Do not add dense tiny text.",
    "- Output one coherent finished illustration, not a collage.",
  ].join("\n")
}
