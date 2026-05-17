import "server-only"

import { createHash } from "node:crypto"

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16)
}

export function openFlipbookRootCacheKey(prompt: string) {
  return `root_${digest(prompt.normalize("NFKC").trim())}`
}

export function openFlipbookNodeCacheKey(input: {
  sessionId: string
  parentNodeId: string
  hotspotId: string
}) {
  return `node_${digest(`${input.sessionId}:${input.parentNodeId}:${input.hotspotId}`)}`
}

export function openFlipbookTransitionCacheKey(input: {
  sessionId: string
  fromNodeId: string
  toNodeId: string
  hotspotId: string
}) {
  return `transition_${digest(
    `${input.sessionId}:${input.fromNodeId}:${input.toNodeId}:${input.hotspotId}`,
  )}`
}
