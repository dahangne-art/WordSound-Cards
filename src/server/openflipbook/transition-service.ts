import "server-only"

import { generateTransition } from "@/src/server/services/layer-demo-transition-service"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookNode,
} from "@/types/openflipbook"

export async function createOpenFlipbookTransition(input: {
  sessionId: string
  parentNode: OpenFlipbookNode
  childNode: OpenFlipbookNode
  hotspot: OpenFlipbookHotspot
  promptOverride?: string
  forceRegenerate?: boolean
  storage?: {
    directorySegments?: string[]
  }
}) {
  return generateTransition({
    sessionId: input.sessionId,
    parentNode: input.parentNode,
    childNode: input.childNode,
    hotspot: input.hotspot,
    promptOverride: input.promptOverride,
    forceRegenerate: input.forceRegenerate,
    storage: input.storage,
  })
}
