import "server-only"

import path from "node:path"

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/

export function assertOpenFlipbookSafeId(value: string, label: string) {
  const normalized = value.trim()
  if (!SAFE_ID_PATTERN.test(normalized)) {
    throw new Error(`${label} is not a safe id`)
  }
  return normalized
}

export function openFlipbookPublicSessionDir(sessionId: string) {
  return path.join(
    process.cwd(),
    "public",
    "openflipbook",
    "sessions",
    assertOpenFlipbookSafeId(sessionId, "sessionId"),
  )
}

export function openFlipbookPublicSessionUrl(sessionId: string) {
  return `/openflipbook/sessions/${assertOpenFlipbookSafeId(sessionId, "sessionId")}`
}

export function openFlipbookSessionDirectorySegments(sessionId: string) {
  return ["openflipbook", "sessions", assertOpenFlipbookSafeId(sessionId, "sessionId")]
}

export function openFlipbookNodeDirectorySegments(input: {
  sessionId: string
  nodeId: string
}) {
  return [
    ...openFlipbookSessionDirectorySegments(input.sessionId),
    "nodes",
    assertOpenFlipbookSafeId(input.nodeId, "nodeId"),
  ]
}

export function openFlipbookNodeMaskDirectorySegments(input: {
  sessionId: string
  nodeId: string
}) {
  return [...openFlipbookNodeDirectorySegments(input), "masks"]
}

export function openFlipbookNodeCutoutDirectorySegments(input: {
  sessionId: string
  nodeId: string
}) {
  return [...openFlipbookNodeDirectorySegments(input), "cutouts"]
}

export function openFlipbookNodeMetadataDirectorySegments(input: {
  sessionId: string
  nodeId: string
}) {
  return [...openFlipbookNodeDirectorySegments(input), "metadata"]
}

export function openFlipbookTransitionDirectorySegments(sessionId: string) {
  return [...openFlipbookSessionDirectorySegments(sessionId), "transitions"]
}

export function openFlipbookNodeAssetPaths(input: {
  sessionId: string
  nodeId: string
}) {
  const sessionDir = openFlipbookPublicSessionDir(input.sessionId)
  const baseUrl = openFlipbookPublicSessionUrl(input.sessionId)
  const nodeId = assertOpenFlipbookSafeId(input.nodeId, "nodeId")
  return {
    nodeDir: path.join(sessionDir, "nodes", nodeId),
    imagePath: path.join(sessionDir, "nodes", nodeId, "image.png"),
    nodeJsonPath: path.join(sessionDir, "nodes", nodeId, "node.json"),
    masksDir: path.join(sessionDir, "nodes", nodeId, "masks"),
    imageUrl: `${baseUrl}/nodes/${nodeId}/image.png`,
    loopTailImagePath: path.join(sessionDir, "nodes", nodeId, "loop-tail.png"),
    loopTailImageUrl: `${baseUrl}/nodes/${nodeId}/loop-tail.png`,
    loopVideoPath: path.join(sessionDir, "nodes", nodeId, "loop.mp4"),
    loopVideoUrl: `${baseUrl}/nodes/${nodeId}/loop.mp4`,
  }
}

export function openFlipbookTransitionAssetPaths(input: {
  sessionId: string
  transitionId: string
}) {
  const sessionDir = openFlipbookPublicSessionDir(input.sessionId)
  const baseUrl = openFlipbookPublicSessionUrl(input.sessionId)
  const transitionId = assertOpenFlipbookSafeId(input.transitionId, "transitionId")
  return {
    transitionPath: path.join(sessionDir, "transitions", `${transitionId}.mp4`),
    transitionJsonPath: path.join(
      sessionDir,
      "transitions",
      `${transitionId}.json`,
    ),
    transitionUrl: `${baseUrl}/transitions/${transitionId}.mp4`,
  }
}
