import "server-only"

import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/src/server/config/business"
import { normalizeLayerDemoGenerationSettings } from "@/lib/layer-demo-generation-settings"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoBudgetSnapshot,
  LayerDemoBudgetUnit,
  LayerDemoFlipbookSession,
  LayerDemoJob,
  LayerDemoJobBillingStatus,
  LayerDemoJobStatus,
  LayerDemoNode,
} from "@/types/layer-demo"

function normalizeBillingStatus(job: LayerDemoJob): LayerDemoJobBillingStatus | null {
  if (!job.billing) return null
  if (job.billing.status) return job.billing.status
  if (job.billing.refundedAt) return "refunded"
  if (job.billing.chargedAt) return "charged"
  return "pending"
}

function jobCostCredits(job: LayerDemoJob) {
  if (job.billing?.costCredits !== undefined) return job.billing.costCredits
  if (job.type === "root_image" || job.type === "detail_image") {
    return LAYER_DEMO_IMAGE_COST_CREDITS
  }
  if (job.type === "loop_video" || job.type === "transition_video") {
    return LAYER_DEMO_VIDEO_COST_CREDITS
  }
  return 0
}

function isChargeableJob(job: LayerDemoJob) {
  return jobCostCredits(job) > 0
}

function layerDemoLoopVideoEnabled() {
  return (
    process.env.LAYER_DEMO_GENERATE_LOOP_VIDEO ??
    process.env.OPENFLIPBOOK_GENERATE_LOOP_VIDEO ??
    "false"
  ).toLowerCase() !== "false"
}

function toUnitStatus(status: LayerDemoJobStatus): LayerDemoBudgetUnit["status"] {
  if (status === "queued") return "queued"
  if (status === "running") return "running"
  if (status === "ready") return "ready"
  if (status === "failed") return "failed"
  if (status === "skipped") return "skipped"
  return "paused"
}

function nodeTitle(session: LayerDemoFlipbookSession, nodeId?: string) {
  if (!nodeId) return ""
  const node = session.nodes[nodeId]
  return node?.title || node?.userPrompt || nodeId
}

function hotspotLabel(input: {
  session: LayerDemoFlipbookSession
  parentNodeId?: string
  hotspotId?: string
}) {
  if (!input.parentNodeId || !input.hotspotId) return ""
  const parent = input.session.nodes[input.parentNodeId]
  const hotspot = parent?.hotspots.find((item) => item.id === input.hotspotId)
  return hotspot?.label || hotspot?.zhLabel || input.hotspotId
}

function jobDepth(session: LayerDemoFlipbookSession, job: LayerDemoJob) {
  if (job.targetNodeId && session.nodes[job.targetNodeId]) {
    return session.nodes[job.targetNodeId]!.depth + 1
  }
  if (job.parentNodeId && session.nodes[job.parentNodeId]) {
    return session.nodes[job.parentNodeId]!.depth + 2
  }
  return 1
}

function jobUnitKind(job: LayerDemoJob): LayerDemoBudgetUnit["kind"] | null {
  if (job.type === "root_image") return "root_image"
  if (job.type === "detail_image") return "detail_image"
  if (job.type === "loop_video") return "page_loop_video"
  if (job.type === "transition_video") return "transition_video"
  return null
}

function jobUnitLabel(session: LayerDemoFlipbookSession, job: LayerDemoJob) {
  if (job.type === "root_image") return "首页图片"
  if (job.type === "detail_image") {
    const label = hotspotLabel({
      session,
      parentNodeId: job.parentNodeId,
      hotspotId: job.targetHotspotId,
    })
    return label ? `${label} 详情页` : "细节页"
  }
  if (job.type === "loop_video") {
    const title = nodeTitle(session, job.targetNodeId)
    return title ? `${title} 页面动效` : "页面动效"
  }
  if (job.type === "transition_video") {
    const label = hotspotLabel({
      session,
      parentNodeId: job.parentNodeId,
      hotspotId: job.targetHotspotId,
    })
    return label ? `${label} 跳转视频` : "跳转视频"
  }
  return job.type
}

function plannedUnit(input: {
  id: string
  kind: LayerDemoBudgetUnit["kind"]
  label: string
  nodeId?: string
  parentNodeId?: string
  hotspotId?: string
  depth: number
  costCredits: number
}): LayerDemoBudgetUnit {
  return {
    id: input.id,
    kind: input.kind,
    label: input.label,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    ...(input.parentNodeId ? { parentNodeId: input.parentNodeId } : {}),
    ...(input.hotspotId ? { hotspotId: input.hotspotId } : {}),
    depth: input.depth,
    status: "planned",
    costCredits: input.costCredits,
    chargedCredits: 0,
  }
}

function addPlannedUnitsForKnownHotspots(input: {
  session: LayerDemoFlipbookSession
  units: LayerDemoBudgetUnit[]
  existingJobKeys: Set<string>
  node: LayerDemoNode
  includeDetails: boolean
  includeTransitions: boolean
  includeLoopVideos: boolean
}) {
  if (!input.includeDetails || input.node.depth + 1 >= input.session.maxDepth) return
  for (const hotspot of input.node.hotspots) {
    const detailKey = `detail_image:${input.node.id}:${hotspot.id}`
    const childNode = Object.values(input.session.nodes).find(
      (node) => node.parentId === input.node.id && node.sourceHotspotId === hotspot.id,
    )
    if (!childNode && !input.existingJobKeys.has(detailKey)) {
      input.units.push(
        plannedUnit({
          id: `planned:${detailKey}`,
          kind: "detail_image",
          label: `${hotspot.label || hotspot.zhLabel} 详情页`,
          parentNodeId: input.node.id,
          hotspotId: hotspot.id,
          depth: input.node.depth + 2,
          costCredits: LAYER_DEMO_IMAGE_COST_CREDITS,
        }),
      )
    }
    const targetChildNodeId = childNode?.id
    if (input.includeTransitions && targetChildNodeId) {
      const transitionKey = `transition_video:${input.node.id}:${hotspot.id}:${targetChildNodeId}`
      const hasTransition = Object.values(input.session.transitions).some(
        (transition) =>
          transition.fromNodeId === input.node.id &&
          transition.toNodeId === targetChildNodeId,
      )
      if (!hasTransition && !input.existingJobKeys.has(transitionKey)) {
        input.units.push(
          plannedUnit({
            id: `planned:${transitionKey}`,
            kind: "transition_video",
            label: `${hotspot.label || hotspot.zhLabel} 跳转视频`,
            nodeId: targetChildNodeId,
            parentNodeId: input.node.id,
            hotspotId: hotspot.id,
            depth: input.node.depth + 2,
            costCredits: LAYER_DEMO_VIDEO_COST_CREDITS,
          }),
        )
      }
    }
  }
  if (input.includeLoopVideos) {
    for (const childNode of Object.values(input.session.nodes).filter(
      (node) => node.parentId === input.node.id,
    )) {
      const loopKey = `loop_video:${childNode.id}`
      if (!childNode.loopVideoUrl && !input.existingJobKeys.has(loopKey)) {
        input.units.push(
          plannedUnit({
            id: `planned:${loopKey}`,
            kind: "page_loop_video",
            label: `${childNode.title || childNode.userPrompt} 页面动效`,
            nodeId: childNode.id,
            depth: childNode.depth + 1,
            costCredits: LAYER_DEMO_VIDEO_COST_CREDITS,
          }),
        )
      }
    }
  }
}

function detailJobKey(job: LayerDemoJob) {
  if (job.type === "detail_image" && job.parentNodeId && job.targetHotspotId) {
    return `detail_image:${job.parentNodeId}:${job.targetHotspotId}`
  }
  if (job.type === "loop_video" && job.targetNodeId) {
    return `loop_video:${job.targetNodeId}`
  }
  if (
    job.type === "transition_video" &&
    job.parentNodeId &&
    job.targetHotspotId &&
    job.targetNodeId
  ) {
    return `transition_video:${job.parentNodeId}:${job.targetHotspotId}:${job.targetNodeId}`
  }
  return `${job.type}:${job.id}`
}

export function getLayerDemoBudgetSnapshot(input: {
  session: LayerDemoFlipbookSession
  jobs: Record<string, LayerDemoJob>
  balanceAtLastRefresh?: number
}): LayerDemoBudgetSnapshot {
  const settings = normalizeLayerDemoGenerationSettings(
    input.session.generationSettings,
  )
  const jobs = Object.values(input.jobs)
  const units: LayerDemoBudgetUnit[] = []
  const warnings: string[] = []
  const loopVideoEnabled = layerDemoLoopVideoEnabled()
  const existingJobKeys = new Set<string>()
  let chargedCredits = 0
  let pendingChargeCredits = 0
  let failedUnchargedCredits = 0

  for (const job of jobs) {
    if (!isChargeableJob(job)) continue
    const kind = jobUnitKind(job)
    if (!kind) continue
    existingJobKeys.add(detailJobKey(job))
    const costCredits = jobCostCredits(job)
    const billingStatus = normalizeBillingStatus(job)
    const charged =
      billingStatus === "charged" || billingStatus === "refunded"
        ? costCredits
        : 0
    if (billingStatus === "charged") {
      chargedCredits += costCredits
    } else if (billingStatus === "refunded") {
      failedUnchargedCredits += costCredits
    } else if (job.status === "failed" || billingStatus === "failed_uncharged") {
      failedUnchargedCredits += costCredits
    } else if (job.status !== "skipped" && job.status !== "paused") {
      pendingChargeCredits += costCredits
    }
    units.push({
      id: job.id,
      kind,
      label: jobUnitLabel(input.session, job),
      ...(job.targetNodeId ? { nodeId: job.targetNodeId } : {}),
      ...(job.parentNodeId ? { parentNodeId: job.parentNodeId } : {}),
      ...(job.targetHotspotId ? { hotspotId: job.targetHotspotId } : {}),
      jobId: job.id,
      depth: jobDepth(input.session, job),
      status: toUnitStatus(job.status),
      costCredits,
      chargedCredits: charged,
    })
  }

  const rootNode = input.session.nodes[input.session.rootNodeId]
  const rootImageKey = "root_image"
  if (rootNode && !jobs.some((job) => job.type === "root_image")) {
    units.push(
      plannedUnit({
        id: `planned:${rootImageKey}`,
        kind: "root_image",
        label: "首页图片",
        nodeId: rootNode.id,
        depth: 1,
        costCredits: LAYER_DEMO_IMAGE_COST_CREDITS,
      }),
    )
  }

  if (
    rootNode?.imageUrl &&
    loopVideoEnabled &&
    (settings.pageMotionMode === "root_only" ||
      settings.pageMotionMode === "all_generated") &&
    !rootNode.loopVideoUrl &&
    !existingJobKeys.has(`loop_video:${rootNode.id}`)
  ) {
    units.push(
      plannedUnit({
        id: `planned:loop_video:${rootNode.id}`,
        kind: "page_loop_video",
        label: "首页页面动效",
        nodeId: rootNode.id,
        depth: 1,
        costCredits: LAYER_DEMO_VIDEO_COST_CREDITS,
      }),
    )
  }

  if (rootNode?.imageUrl && settings.pregenerationDepth >= 2) {
    addPlannedUnitsForKnownHotspots({
      session: input.session,
      units,
      existingJobKeys,
      node: rootNode,
      includeDetails: true,
      includeTransitions: settings.transitionVideoMode === "prefetch",
      includeLoopVideos:
        loopVideoEnabled && settings.pageMotionMode === "all_generated",
    })
  }

  if (settings.pregenerationDepth >= 3) {
    for (const node of Object.values(input.session.nodes).filter(
      (item) => item.depth === 1 && item.imageUrl,
    )) {
      addPlannedUnitsForKnownHotspots({
        session: input.session,
        units,
        existingJobKeys,
        node,
        includeDetails: true,
        includeTransitions: settings.transitionVideoMode === "prefetch",
        includeLoopVideos:
          loopVideoEnabled && settings.pageMotionMode === "all_generated",
      })
    }
  }

  const estimatedKnownCredits = units.reduce(
    (sum, unit) => sum + unit.costCredits,
    0,
  )
  const plannedPendingCredits = units
    .filter((unit) => unit.status === "planned")
    .reduce((sum, unit) => sum + unit.costCredits, 0)
  const totalPendingCredits = pendingChargeCredits + plannedPendingCredits
  const remainingBudgetCredits =
    settings.budgetCapCredits - chargedCredits - totalPendingCredits
  if (estimatedKnownCredits > settings.budgetCapCredits) {
    warnings.push("budget_exceeded")
  }
  if (!rootNode?.imageUrl) {
    warnings.push("hotspots_pending")
  }
  if (settings.pregenerationDepth === 3) {
    warnings.push("third_layer_dynamic_estimate")
  }
  if (!loopVideoEnabled && settings.pageMotionMode !== "off") {
    warnings.push("loop_video_disabled")
  }

  const readyNodes = Object.values(input.session.nodes).filter((node) =>
    Boolean(node.imageUrl),
  )
  const maxDepthReached = readyNodes.reduce(
    (max, node) => Math.max(max, node.depth + 1),
    0,
  )

  return {
    capCredits: settings.budgetCapCredits,
    estimatedKnownCredits,
    chargedCredits,
    pendingChargeCredits: totalPendingCredits,
    failedUnchargedCredits,
    remainingBudgetCredits,
    ...(input.balanceAtLastRefresh !== undefined
      ? { balanceAtLastRefresh: input.balanceAtLastRefresh }
      : {}),
    discovery: {
      knownPages: readyNodes.length,
      knownHotspots: readyNodes.reduce(
        (sum, node) => sum + node.hotspots.length,
        0,
      ),
      pendingDiscoveryPages: units.filter(
        (unit) =>
          unit.kind === "detail_image" &&
          (unit.status === "planned" ||
            unit.status === "queued" ||
            unit.status === "running"),
      ).length,
      maxDepthReached,
    },
    units,
    warnings,
    updatedAt: nowIso(),
  }
}
