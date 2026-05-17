import "server-only"

import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
  LayerDemoTransition,
} from "@/types/layer-demo"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookJob,
  OpenFlipbookNode,
  OpenFlipbookSession,
  OpenFlipbookSessionStatus,
  OpenFlipbookTransition,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function inferSessionStatus(session: LayerDemoFlipbookSession): OpenFlipbookSessionStatus {
  if (session.openFlipbookStatus === "creating" || session.openFlipbookStatus === "failed") {
    return session.openFlipbookStatus
  }
  const root = session.nodes[session.rootNodeId]
  if (!root) return "failed"
  const nodes = Object.values(session.nodes)
  const hasFallback = Object.values(session.transitions).some(
    (transition) => transition.provider === "fallback_css",
  )
  const hasPartialNode = nodes.some((node) => node.hotspots.length === 0)
  if (hasPartialNode || hasFallback) return "partial_ready"
  return nodes.length > 1 ? "ready" : "root_ready"
}

function toOpenFlipbookHotspot(
  hotspot: LayerDemoHotspot,
  node: LayerDemoNode,
): OpenFlipbookHotspot {
  return {
    ...hotspot,
    nodeId: node.id,
    clickableScore: hotspot.confidence,
    learning: hotspot.detail,
    canDrillDown: true,
    detailPagePromptHint: hotspot.nextPrompt,
    category: hotspot.category,
    pronunciationText: hotspot.pronunciationText,
    audioUrl: hotspot.audioUrl,
    contextNote: hotspot.contextNote,
    detailPagePrompt: hotspot.detailPagePrompt,
    learningOverlay: hotspot.learningOverlay,
  }
}

function asIntentPlan(value: unknown) {
  return value && typeof value === "object"
    ? (value as OpenFlipbookIntentPlan)
    : undefined
}

function asContentPlan(value: unknown) {
  return value && typeof value === "object"
    ? (value as OpenFlipbookContentPlan)
    : undefined
}

function asVisualBrief(value: unknown) {
  return value && typeof value === "object"
    ? (value as OpenFlipbookVisualBrief)
    : undefined
}

function summarizePrompt(node: LayerDemoNode) {
  const intentType = node.intentType ?? "custom_scene"
  const role = node.imageRole ?? (node.depth === 0 ? "root" : "detail")
  return `${role} ${intentType} page for: ${node.title || node.userPrompt}`.slice(0, 180)
}

function summarizeTransitionPrompt(transition: LayerDemoTransition) {
  return `transition ${transition.fromNodeId} -> ${transition.toNodeId} via hotspot ${transition.sourceHotspotId}`.slice(0, 180)
}

export function toOpenFlipbookNode(
  node: LayerDemoNode,
  sessionId?: string,
): OpenFlipbookNode {
  const hasMasks = node.hotspots.some((hotspot) => Boolean(hotspot.mask))
  const loopVideoStatus = node.loopVideoUrl
    ? "ready"
    : node.diagnostics.warnings.includes("loop_video_failed")
      ? "failed"
      : node.diagnostics.warnings.includes("loop_video_skipped")
        ? "skipped"
        : node.diagnostics.warnings.includes("loop_video_queued")
          ? "queued"
          : "idle"
  return {
    ...node,
    imagePrompt: summarizePrompt(node),
    sessionId,
    parentNodeId: node.parentId ?? null,
    sourceHotspotId: node.sourceHotspotId,
    prompt: undefined,
    promptSummary: summarizePrompt(node),
    learningGoal: node.userPrompt,
    status: node.hotspots.length > 0 ? (hasMasks ? "ready" : "partial_ready") : "partial_ready",
    intentType: node.intentType,
    visualBrief: asVisualBrief(node.visualBrief),
    imageRole: node.imageRole,
    loopVideoStatus,
    loopTailImageUrl: node.loopTailImageUrl,
    hotspots: node.hotspots.map((hotspot) => toOpenFlipbookHotspot(hotspot, node)),
  }
}

export function toOpenFlipbookTransition(
  transition: LayerDemoTransition,
  sessionId?: string,
): OpenFlipbookTransition {
  return {
    ...transition,
    prompt: summarizeTransitionPrompt(transition),
    sessionId,
    durationSec: Math.max(1, Math.round((transition.durationMs || 2000) / 1000)),
  }
}

export function toOpenFlipbookSession(input: {
  session: LayerDemoFlipbookSession
  jobs?: Record<string, OpenFlipbookJob>
}): OpenFlipbookSession {
  const root = input.session.nodes[input.session.rootNodeId]
  return {
    ...input.session,
    prompt: root?.userPrompt ?? "",
    status: inferSessionStatus(input.session),
    maxHotspotsPerNode: Math.max(
      1,
      ...Object.values(input.session.nodes).map((node) => node.hotspots.length),
    ),
    intentPlan: asIntentPlan(input.session.intentPlan),
    contentPlan: asContentPlan(input.session.contentPlan),
    visualBrief: asVisualBrief(input.session.visualBrief),
    promptFrameworkVersion: input.session.promptFrameworkVersion,
    learningMode: input.session.learningMode,
    nodes: Object.fromEntries(
      Object.values(input.session.nodes).map((node) => [
        node.id,
        toOpenFlipbookNode(node, input.session.id),
      ]),
    ),
    transitions: Object.fromEntries(
      Object.values(input.session.transitions).map((transition) => [
        transition.id,
        toOpenFlipbookTransition(transition, input.session.id),
      ]),
    ),
    jobs: input.jobs ?? {},
  }
}
