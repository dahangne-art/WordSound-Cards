import "server-only"

import { planOpenFlipbookContent } from "@/src/server/openflipbook/prompt-framework/content-planner"
import { buildOpenFlipbookDetailImagePromptV2 } from "@/src/server/openflipbook/prompt-framework/detail-page-prompt"
import { buildOpenFlipbookHotspotDiscoveryPromptV2 } from "@/src/server/openflipbook/prompt-framework/hotspot-discovery-prompt"
import { buildOpenFlipbookLearningMetadataPrompt } from "@/src/server/openflipbook/prompt-framework/learning-metadata-prompt"
import { routeOpenFlipbookIntent } from "@/src/server/openflipbook/prompt-framework/intent-router"
import { buildOpenFlipbookRootImagePromptV2 } from "@/src/server/openflipbook/prompt-framework/root-image-prompt"
import { buildOpenFlipbookTransitionPromptV2 } from "@/src/server/openflipbook/prompt-framework/transition-prompt"
import { createOpenFlipbookVisualBrief } from "@/src/server/openflipbook/prompt-framework/visual-director"
import {
  OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION,
} from "@/src/server/openflipbook/prompt-framework/types"
export { createOpenFlipbookPromptCacheKey } from "@/src/server/openflipbook/prompt-framework/cache-key"
export {
  openFlipbookContentPlanSchema,
  openFlipbookIntentPlanSchema,
  openFlipbookIntentTypeSchema,
  openFlipbookVisualBriefSchema,
  validateOpenFlipbookContentPlan,
  validateOpenFlipbookIntentPlan,
  validateOpenFlipbookVisualBrief,
  sanitizeOpenFlipbookPromptText,
} from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

export { OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION }
export {
  buildOpenFlipbookDetailImagePromptV2,
  buildOpenFlipbookHotspotDiscoveryPromptV2,
  buildOpenFlipbookLearningMetadataPrompt,
  buildOpenFlipbookRootImagePromptV2,
  buildOpenFlipbookTransitionPromptV2,
  createOpenFlipbookVisualBrief,
  planOpenFlipbookContent,
  routeOpenFlipbookIntent,
}

export function createOpenFlipbookPromptPlan(userPrompt: string): {
  intentPlan: OpenFlipbookIntentPlan
  contentPlan: OpenFlipbookContentPlan
  visualBrief: OpenFlipbookVisualBrief
  promptFrameworkVersion: string
} {
  const sanitizedPrompt = userPrompt.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 120)
  const intentPlan = routeOpenFlipbookIntent(sanitizedPrompt)
  const contentPlan = planOpenFlipbookContent({ intentPlan, userPrompt: sanitizedPrompt })
  const visualBrief = createOpenFlipbookVisualBrief({
    intentPlan,
    contentPlan,
    userPrompt: sanitizedPrompt,
  })
  return {
    intentPlan,
    contentPlan,
    visualBrief,
    promptFrameworkVersion: OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION,
  }
}
