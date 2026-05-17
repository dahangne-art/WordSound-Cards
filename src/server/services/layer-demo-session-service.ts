import "server-only"

import { randomUUID } from "node:crypto"
import { mkdir, readFile } from "node:fs/promises"
import path from "node:path"

import { nowIso } from "@/src/server/utils/time"
import { writeJsonAtomic } from "@/src/server/utils/atomic-json"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoHotspotDrillState,
  LayerDemoLoopTrackSet,
  LayerDemoNode,
  LayerDemoPage,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

const DEFAULT_SESSION_ROOT = ".layer-demo/sessions"
const LEGACY_SESSION_ROOT = ".next/layer-demo-sessions"
const DEFAULT_MAX_DEPTH = 3

export class LayerDemoSessionError extends Error {
  status: number
  exposeMessage: string

  constructor(
    message: string,
    options?: {
      status?: number
      exposeMessage?: string
    },
  ) {
    super(message)
    this.name = "LayerDemoSessionError"
    this.status = options?.status ?? 500
    this.exposeMessage = options?.exposeMessage ?? message
  }
}

function readPositiveInteger(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function assertSafeId(value: string, label: string) {
  const normalized = value.trim()
  if (!/^[a-zA-Z0-9_-]+$/.test(normalized)) {
    throw new LayerDemoSessionError(`invalid ${label}`, {
      status: 400,
      exposeMessage: `${label} 不合法`,
    })
  }
  return normalized
}

function resolveSessionRoot(root: string) {
  return path.isAbsolute(root) ? root : path.join(process.cwd(), root)
}

function readSessionRoot() {
  return process.env.LAYER_DEMO_SESSION_ROOT?.trim() || DEFAULT_SESSION_ROOT
}

export function getLayerDemoSessionDir(sessionId: string) {
  return path.join(resolveSessionRoot(readSessionRoot()), assertSafeId(sessionId, "sessionId"))
}

function legacySessionDir(sessionId: string) {
  return path.join(resolveSessionRoot(LEGACY_SESSION_ROOT), assertSafeId(sessionId, "sessionId"))
}

function sessionDir(sessionId: string) {
  return getLayerDemoSessionDir(sessionId)
}

function sessionJsonPath(sessionId: string) {
  return path.join(sessionDir(sessionId), "session.json")
}

function nodeJsonPath(sessionId: string, nodeId: string) {
  return path.join(sessionDir(sessionId), "nodes", assertSafeId(nodeId, "nodeId") + ".json")
}

function transitionJsonPath(sessionId: string, transitionId: string) {
  return path.join(
    sessionDir(sessionId),
    "transitions",
    assertSafeId(transitionId, "transitionId") + ".json",
  )
}

function trackJsonPath(sessionId: string, transitionId: string) {
  return path.join(
    sessionDir(sessionId),
    "tracks",
    assertSafeId(transitionId, "transitionId") + ".json",
  )
}

async function ensureSessionDirs(sessionId: string) {
  const root = sessionDir(sessionId)
  await Promise.all([
    mkdir(root, { recursive: true }),
    mkdir(path.join(root, "nodes"), { recursive: true }),
    mkdir(path.join(root, "transitions"), { recursive: true }),
    mkdir(path.join(root, "tracks"), { recursive: true }),
  ])
}

async function readJson<T>(filePath: string, exposeMessage: string): Promise<T> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === "ENOENT") {
      throw new LayerDemoSessionError("session file not found", {
        status: 404,
        exposeMessage,
      })
    }
    if (error instanceof SyntaxError) {
      throw new LayerDemoSessionError("session json parse failed", {
        status: 500,
        exposeMessage: "Session 缓存损坏，请重新生成",
      })
    }
    throw error
  }
}

async function readSessionJson<T>(
  sessionId: string,
  filePathForRoot: (rootDir: string) => string,
  exposeMessage: string,
): Promise<T> {
  const primaryPath = filePathForRoot(sessionDir(sessionId))
  try {
    return await readJson<T>(primaryPath, exposeMessage)
  } catch (error) {
    if (!(error instanceof LayerDemoSessionError) || error.status !== 404) {
      throw error
    }
    return readJson<T>(filePathForRoot(legacySessionDir(sessionId)), exposeMessage)
  }
}

async function writeJson(filePath: string, data: unknown) {
  await writeJsonAtomic(filePath, data)
}

export function getLayerDemoMaxDepth() {
  return Math.max(1, Math.min(8, readPositiveInteger("LAYER_DEMO_MAX_DEPTH", DEFAULT_MAX_DEPTH)))
}

export function createRootNodeFromPage(page: LayerDemoPage): LayerDemoNode {
  return {
    ...page,
    depth: 0,
    title: page.userPrompt,
    childNodeIds: [],
    createdAt: page.diagnostics.createdAt,
  }
}

export function createChildNode(input: {
  page: LayerDemoPage
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}): LayerDemoNode {
  return {
    ...input.page,
    parentId: input.parentNode.id,
    depth: input.parentNode.depth + 1,
    title:
      input.hotspot.detail?.nextPageTitle ||
      `${input.hotspot.label} detail`,
    sourceHotspotId: input.hotspot.id,
    childNodeIds: [],
    createdAt: input.page.diagnostics.createdAt,
  }
}

export async function createLayerDemoSession(
  rootNode: LayerDemoNode,
  options?: {
    sessionId?: string
    maxDepth?: number
  },
) {
  const now = nowIso()
  const sessionId = options?.sessionId ?? `lds_${randomUUID()}`
  const session: LayerDemoFlipbookSession = {
    id: sessionId,
    rootNodeId: rootNode.id,
    currentNodeId: rootNode.id,
    nodes: {
      [rootNode.id]: rootNode,
    },
    transitions: {},
    tracks: {},
    history: [rootNode.id],
    maxDepth: options?.maxDepth ?? getLayerDemoMaxDepth(),
    createdAt: now,
    updatedAt: now,
  }
  await ensureSessionDirs(sessionId)
  await writeLayerDemoSession(session)
  await writeJson(nodeJsonPath(sessionId, rootNode.id), rootNode)
  return session
}

export async function readLayerDemoSession(sessionId: string) {
  return readSessionJson<LayerDemoFlipbookSession>(
    sessionId,
    (rootDir) => path.join(rootDir, "session.json"),
    "Session 不存在，请重新生成",
  )
}

export async function writeLayerDemoSession(session: LayerDemoFlipbookSession) {
  const nextSession = {
    ...session,
    updatedAt: nowIso(),
  }
  await ensureSessionDirs(nextSession.id)
  await writeJson(sessionJsonPath(nextSession.id), nextSession)
  return nextSession
}

export async function addNodeToSession(sessionId: string, node: LayerDemoNode) {
  const session = await readLayerDemoSession(sessionId)
  const nextSession: LayerDemoFlipbookSession = {
    ...session,
    nodes: {
      ...session.nodes,
      [node.id]: node,
    },
  }

  if (node.parentId) {
    const parent = nextSession.nodes[node.parentId]
    if (parent && !parent.childNodeIds.includes(node.id)) {
      nextSession.nodes[node.parentId] = {
        ...parent,
        childNodeIds: [...parent.childNodeIds, node.id],
      }
    }
  }

  await writeJson(nodeJsonPath(sessionId, node.id), node)
  return writeLayerDemoSession(nextSession)
}

export async function updateLayerDemoNode(input: {
  sessionId: string
  node: LayerDemoNode
}) {
  return addNodeToSession(input.sessionId, input.node)
}

export async function addTransitionToSession(
  sessionId: string,
  transition: LayerDemoTransition,
) {
  const session = await readLayerDemoSession(sessionId)
  const nextSession: LayerDemoFlipbookSession = {
    ...session,
    transitions: {
      ...session.transitions,
      [transition.id]: transition,
    },
    activeTransitionId: transition.id,
  }
  await writeJson(transitionJsonPath(sessionId, transition.id), transition)
  return writeLayerDemoSession(nextSession)
}

export async function addTrackSetToSession(
  sessionId: string,
  trackSet: LayerDemoVideoTrackSet,
) {
  const session = await readLayerDemoSession(sessionId)
  const nextSession: LayerDemoFlipbookSession = {
    ...session,
    tracks: {
      ...session.tracks,
      [trackSet.transitionId]: trackSet,
    },
  }
  await writeJson(trackJsonPath(sessionId, trackSet.transitionId), trackSet)
  return writeLayerDemoSession(nextSession)
}

export async function addLoopTrackSetToNode(input: {
  sessionId: string
  nodeId: string
  trackSet: LayerDemoLoopTrackSet
}) {
  const session = await readLayerDemoSession(input.sessionId)
  const node = session.nodes[input.nodeId]
  if (!node) {
    throw new LayerDemoSessionError("node not found", {
      status: 404,
      exposeMessage: "节点不存在",
    })
  }
  const nextNode: LayerDemoNode = {
    ...node,
    loopTrackSet: input.trackSet,
  }
  const nextSession: LayerDemoFlipbookSession = {
    ...session,
    nodes: {
      ...session.nodes,
      [input.nodeId]: nextNode,
    },
  }
  await writeJson(nodeJsonPath(input.sessionId, input.nodeId), nextNode)
  return writeLayerDemoSession(nextSession)
}

export async function setCurrentLayerDemoNode(sessionId: string, nodeId: string) {
  const session = await readLayerDemoSession(sessionId)
  if (!session.nodes[nodeId]) {
    throw new LayerDemoSessionError("node not found", {
      status: 404,
      exposeMessage: "节点不存在",
    })
  }
  const existingIndex = session.history.indexOf(nodeId)
  const history =
    existingIndex >= 0
      ? session.history.slice(0, existingIndex + 1)
      : [...session.history, nodeId]
  return writeLayerDemoSession({
    ...session,
    currentNodeId: nodeId,
    history,
  })
}

export function findChildNodeByHotspot(
  session: LayerDemoFlipbookSession,
  parentNodeId: string,
  hotspotId: string,
) {
  return (
    Object.values(session.nodes).find(
      (node) => node.parentId === parentNodeId && node.sourceHotspotId === hotspotId,
    ) ?? null
  )
}

export function findTransitionByNodes(
  session: LayerDemoFlipbookSession,
  fromNodeId: string,
  toNodeId: string,
) {
  const candidates = Object.values(session.transitions).filter(
    (transition) =>
      transition.fromNodeId === fromNodeId && transition.toNodeId === toNodeId,
  )
  return (
    candidates.sort((a, b) => {
      const score = (transition: LayerDemoTransition) =>
        (transition.videoUrl ? 20 : 0) +
        (transition.status === "ready" ? 10 : 0) -
        (transition.status === "failed" ? 10 : 0)
      const scoreDelta = score(b) - score(a)
      if (scoreDelta !== 0) return scoreDelta
      return b.updatedAt.localeCompare(a.updatedAt)
    })[0] ?? null
  )
}

export function getNodeBreadcrumb(
  session: LayerDemoFlipbookSession,
  nodeId: string,
) {
  const breadcrumb: LayerDemoNode[] = []
  let cursor: LayerDemoNode | undefined = session.nodes[nodeId]
  while (cursor) {
    const current: LayerDemoNode = cursor
    breadcrumb.unshift(current)
    cursor = current.parentId ? session.nodes[current.parentId] : undefined
  }
  return breadcrumb
}

export function canDrillNode(node: LayerDemoNode, maxDepth: number) {
  return node.depth + 1 < maxDepth
}

export async function updateNodeHotspotDrillState(input: {
  sessionId: string
  nodeId: string
  hotspotId: string
  drill: LayerDemoHotspotDrillState
}) {
  const session = await readLayerDemoSession(input.sessionId)
  const node = session.nodes[input.nodeId]
  if (!node) {
    throw new LayerDemoSessionError("node not found", {
      status: 404,
      exposeMessage: "节点不存在",
    })
  }
  const nextNode: LayerDemoNode = {
    ...node,
    hotspots: node.hotspots.map((hotspot) =>
      hotspot.id === input.hotspotId
        ? {
            ...hotspot,
            drill: input.drill,
          }
        : hotspot,
    ),
  }
  const nextSession = {
    ...session,
    nodes: {
      ...session.nodes,
      [nextNode.id]: nextNode,
    },
  }
  await writeJson(nodeJsonPath(input.sessionId, nextNode.id), nextNode)
  return writeLayerDemoSession(nextSession)
}

export function toLayerDemoSessionErrorResponse(error: unknown) {
  if (error instanceof LayerDemoSessionError) {
    return {
      message: error.exposeMessage,
      status: error.status,
    }
  }
  return null
}
