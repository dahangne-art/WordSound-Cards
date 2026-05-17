import "server-only"

import { createHash } from "node:crypto"

import { OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION } from "@/src/server/openflipbook/prompt-framework/types"
import type {
  OpenFlipbookIntentPlan,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value)
}

function hash(value: string) {
  return createHash("sha1").update(value).digest("hex").slice(0, 12)
}

export function createOpenFlipbookPromptCacheKey(input: {
  intentPlan: OpenFlipbookIntentPlan
  visualBrief: OpenFlipbookVisualBrief
  scope: "root" | "detail"
  prompt: string
  sourceHotspotId?: string
}) {
  const visualBriefHash = hash(stableStringify(input.visualBrief))
  const promptHash = hash(input.prompt.normalize("NFKC").trim())
  const hotspotHash = input.sourceHotspotId ? hash(input.sourceHotspotId) : "root"
  return [
    OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION,
    input.intentPlan.intentType,
    input.scope,
    visualBriefHash,
    promptHash,
    hotspotHash,
  ].join(":")
}
