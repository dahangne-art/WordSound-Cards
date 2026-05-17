import "server-only"

import {
  buildOpenFlipbookDetailImagePromptV2,
  buildOpenFlipbookHotspotDiscoveryPromptV2,
  buildOpenFlipbookRootImagePromptV2,
  buildOpenFlipbookTransitionPromptV2,
  createOpenFlipbookPromptPlan,
} from "@/src/server/openflipbook/prompt-framework"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookHotspot,
  OpenFlipbookIntentPlan,
  OpenFlipbookNode,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function ensurePromptPlan(input: {
  userPrompt: string
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
}) {
  if (input.intentPlan && input.contentPlan && input.visualBrief) {
    return {
      intentPlan: input.intentPlan,
      contentPlan: input.contentPlan,
      visualBrief: input.visualBrief,
    }
  }
  return createOpenFlipbookPromptPlan(input.userPrompt)
}

export function buildOpenFlipbookRootImagePrompt(
  prompt: string,
  plan?: {
    intentPlan?: OpenFlipbookIntentPlan
    contentPlan?: OpenFlipbookContentPlan
    visualBrief?: OpenFlipbookVisualBrief
  },
) {
  const resolved = ensurePromptPlan({
    userPrompt: prompt,
    ...plan,
  })
  return buildOpenFlipbookRootImagePromptV2({
    userPrompt: prompt,
    ...resolved,
  })
}

export function buildOpenFlipbookHotspotPrompt(input: {
  userPrompt: string
  imagePrompt: string
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
}) {
  const resolved = ensurePromptPlan(input)
  return buildOpenFlipbookHotspotDiscoveryPromptV2({
    userPrompt: input.userPrompt,
    imagePrompt: input.imagePrompt,
    ...resolved,
  })
}

export function buildOpenFlipbookDetailImagePrompt(input: {
  parentNode: OpenFlipbookNode
  hotspot: OpenFlipbookHotspot
  intentPlan?: OpenFlipbookIntentPlan
  visualBrief?: OpenFlipbookVisualBrief
}) {
  const plan = createOpenFlipbookPromptPlan(input.parentNode.userPrompt)
  return buildOpenFlipbookDetailImagePromptV2({
    parentNode: input.parentNode,
    hotspot: input.hotspot,
    intentPlan: input.intentPlan ?? plan.intentPlan,
    visualBrief: input.visualBrief ?? input.parentNode.visualBrief ?? plan.visualBrief,
  })
}

export function buildOpenFlipbookTransitionPrompt(input: {
  parentNode: OpenFlipbookNode
  childNode: OpenFlipbookNode
  hotspot: OpenFlipbookHotspot
  intentPlan?: OpenFlipbookIntentPlan
  visualBrief?: OpenFlipbookVisualBrief
}) {
  const plan = createOpenFlipbookPromptPlan(input.parentNode.userPrompt)
  return buildOpenFlipbookTransitionPromptV2({
    parentNode: input.parentNode,
    childNode: input.childNode,
    hotspot: input.hotspot,
    intentPlan: input.intentPlan ?? plan.intentPlan,
    visualBrief: input.visualBrief ?? input.parentNode.visualBrief ?? plan.visualBrief,
  })
}
