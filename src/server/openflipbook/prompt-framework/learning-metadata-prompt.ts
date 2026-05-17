import "server-only"

import { sanitizeOpenFlipbookPromptText } from "@/src/server/openflipbook/prompt-framework/schemas"
import type { OpenFlipbookHotspot, OpenFlipbookIntentPlan } from "@/types/openflipbook"

export function buildOpenFlipbookLearningMetadataPrompt(input: {
  userPrompt: string
  intentPlan: OpenFlipbookIntentPlan
  hotspots: OpenFlipbookHotspot[]
}) {
  const userPrompt = sanitizeOpenFlipbookPromptText(input.userPrompt, 180)
  const hotspots = input.hotspots
    .map((hotspot, index) => `${index + 1}. ${hotspot.label} / ${hotspot.zhLabel} (${hotspot.category ?? "detail"})`)
    .join("\n")
  return [
    "Create contextual English-learning metadata for visible OpenFlipbook hotspots.",
    "",
    "Important: this metadata is shown in the side panel. It must not change the image prompt or visual layout.",
    "",
    "User topic:",
    userPrompt,
    "",
    `Intent type: ${input.intentPlan.intentType}`,
    "",
    "Hotspots:",
    hotspots,
    "",
    "For each hotspot, create:",
    "- zhName",
    "- enName",
    "- category",
    "- pronunciationText",
    "- simpleEnglishSentence",
    "- chineseTranslation",
    "- contextNote",
    "- usefulVocabulary, 2 to 4 items",
    "- detailBullets, 2 to 4 short points",
    "- nextPageTitle",
    "",
    "Rules:",
    "- English must be natural and useful in the current context.",
    "- Chinese must be concise.",
    "- Tie every sentence to the current page topic.",
    "- Do not output markdown.",
  ].join("\n")
}
