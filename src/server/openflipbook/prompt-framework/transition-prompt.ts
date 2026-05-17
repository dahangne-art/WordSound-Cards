import "server-only"

import { sanitizeOpenFlipbookPromptText } from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookIntentPlan,
  OpenFlipbookNode,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

export function buildOpenFlipbookTransitionPromptV2(input: {
  parentNode: OpenFlipbookNode
  childNode: OpenFlipbookNode
  hotspot: OpenFlipbookHotspot
  intentPlan: OpenFlipbookIntentPlan
  visualBrief: OpenFlipbookVisualBrief
}) {
  const intentMotion = (() => {
    if (input.intentPlan.intentType === "travel_map" || input.intentPlan.intentType === "city_guide") {
      return [
        "The camera follows a subtle dotted-route feeling from the full illustrated guide page toward the selected place or icon.",
        "The selected map icon expands into the full detail illustration while preserving the travel-journal style.",
      ]
    }
    if (input.intentPlan.intentType === "object_explainer" || input.intentPlan.intentType === "product_showcase") {
      return [
        "The camera gently moves into the selected part or feature.",
        "The object stays stable as the page reveals a complete detail illustration of that part.",
      ]
    }
    if (input.intentPlan.intentType === "process_diagram") {
      return [
        "The camera follows the process arrow or visual path into the selected step.",
        "The selected step expands into a full detail page without becoming a UI slide.",
      ]
    }
    if (input.intentPlan.intentType === "history_timeline") {
      return [
        "The camera glides along the timeline path toward the selected event or artifact.",
        "The selected event resolves into a complete historical detail scene.",
      ]
    }
    if (input.intentPlan.intentType === "story_scene") {
      return [
        "The camera uses a cinematic focus shift toward the selected character, prop, or action.",
        "The story beat expands into the full detail illustration while keeping the same atmosphere.",
      ]
    }
    if (input.intentPlan.intentType === "science_explainer") {
      return [
        "The camera moves into the selected structure or phenomenon as if entering a clearer explanatory layer.",
        "The detail page reveals the subject with stable structure and scale continuity.",
      ]
    }
    return [
      `The camera gently moves from the full illustrated page toward the selected subject: ${input.hotspot.label}.`,
      "The selected subject stays visually central as the scene resolves into the next detailed page.",
    ]
  })()

  return [
    "A smooth interactive OpenFlipbook first-frame/end-frame transition.",
    "",
    `Parent page: ${sanitizeOpenFlipbookPromptText(input.parentNode.title || input.parentNode.userPrompt, 160)}`,
    `Selected subject: ${sanitizeOpenFlipbookPromptText(input.hotspot.label, 80)}`,
    `Next page: ${sanitizeOpenFlipbookPromptText(input.childNode.title, 160)}`,
    `Intent type: ${input.intentPlan.intentType}`,
    "",
    ...intentMotion,
    "",
    "Style continuity:",
    `- ${input.visualBrief.artStyle}`,
    `- Palette: ${input.visualBrief.palette.join(", ")}`,
    "",
    "Rules:",
    "- Parent image is the first frame.",
    "- Child image is the final frame.",
    "- The selected subject remains the visual anchor.",
    "- No hard cuts.",
    "- No UI overlay.",
    "- No extra text overlays.",
    "- No cursor, buttons, masks, red boxes, or app chrome.",
    "- Preserve a stable composition and polished illustrated feeling.",
  ].join("\n")
}
