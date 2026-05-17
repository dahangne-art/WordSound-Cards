import "server-only"

import * as z from "zod"

import type {
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookIntentType,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

export function sanitizeOpenFlipbookPromptText(value: string, maxLength = 1200) {
  return value
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
}

export const openFlipbookIntentTypeSchema = z.enum([
  "travel_map",
  "city_guide",
  "object_explainer",
  "process_diagram",
  "story_scene",
  "history_timeline",
  "science_explainer",
  "product_showcase",
  "daily_life_scene",
  "food_guide",
  "museum_exhibit",
  "custom_scene",
]) satisfies z.ZodType<OpenFlipbookIntentType>

export const openFlipbookIntentPlanSchema = z.object({
  intentType: openFlipbookIntentTypeSchema,
  subject: z.string().min(1),
  audience: z.string().min(1),
  visualPriority: z.enum(["high", "medium", "low"]),
  learningMode: z.literal("english_overlay"),
  needsKnowledgeExpansion: z.boolean(),
  expectedHotspotTypes: z.array(z.string().min(1)).min(1),
  styleHints: z.array(z.string()),
  negativeIntentHints: z.array(z.string()),
  confidence: z.number().finite().min(0).max(1),
}) satisfies z.ZodType<OpenFlipbookIntentPlan>

export const openFlipbookPlannedContentItemSchema = z.object({
  zhName: z.string().min(1),
  enName: z.string().min(1),
  category: z.string().min(1),
  reason: z.string().min(1),
})

export const openFlipbookContentPlanSchema = z.object({
  mustInclude: z.array(openFlipbookPlannedContentItemSchema).min(1).max(14),
  niceToHave: z.array(openFlipbookPlannedContentItemSchema),
  avoid: z.array(z.string()),
  hotspotCandidates: z.array(z.string()).min(1),
  contentHierarchy: z.object({
    primary: z.array(openFlipbookPlannedContentItemSchema),
    secondary: z.array(openFlipbookPlannedContentItemSchema),
    decorative: z.array(openFlipbookPlannedContentItemSchema),
  }),
  knowledgeNotes: z.array(z.string()),
  languageContext: z.string().min(1),
}) satisfies z.ZodType<OpenFlipbookContentPlan>

export const openFlipbookVisualBriefSchema = z.object({
  artStyle: z.string().min(1),
  composition: z.string().min(1),
  palette: z.array(z.string().min(1)).min(1),
  layoutRules: z.array(z.string().min(1)).min(1),
  interactionRules: z.array(z.string().min(1)).min(1),
  labelPolicy: z.string().min(1),
  negativeRules: z.array(z.string().min(1)).min(1),
  continuityRules: z.array(z.string().min(1)).min(1),
  motionRules: z.array(z.string().min(1)).min(1),
}) satisfies z.ZodType<OpenFlipbookVisualBrief>

export function validateOpenFlipbookIntentPlan(
  value: OpenFlipbookIntentPlan,
): OpenFlipbookIntentPlan {
  return openFlipbookIntentPlanSchema.parse(value)
}

export function validateOpenFlipbookContentPlan(
  value: OpenFlipbookContentPlan,
): OpenFlipbookContentPlan {
  return openFlipbookContentPlanSchema.parse(value)
}

export function validateOpenFlipbookVisualBrief(
  value: OpenFlipbookVisualBrief,
): OpenFlipbookVisualBrief {
  return openFlipbookVisualBriefSchema.parse(value)
}
