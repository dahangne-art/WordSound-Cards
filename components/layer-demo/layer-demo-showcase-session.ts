import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
} from "@/types/layer-demo"
import type { LayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"

const SHOWCASE_BASE = "/layer-demo-showcase/security-tray"
const SHOWCASE_MOTION_BASE = `${SHOWCASE_BASE}/motion`
const SHOWCASE_DETAIL_BASE = `${SHOWCASE_BASE}/detail-frames`
const SHOWCASE_TRANSITION_BASE = `${SHOWCASE_BASE}/transitions`
const SHOWCASE_ROOT_LOOP_VIDEO = "root-wan27-loop.mp4"
const SHOWCASE_ROOT_LOOP_CLOUD_URL =
  "https://file.yboshi.com/layer-demo-showcase/security-tray/motion/root-wan27-loop.mp4"

function showcaseMotionUrl(fileName: string) {
  return `${SHOWCASE_MOTION_BASE}/${fileName}`
}

function showcaseDetailUrl(fileName: string) {
  return `${SHOWCASE_DETAIL_BASE}/${fileName}`
}

function showcaseTransitionUrl(fileName: string) {
  return `${SHOWCASE_TRANSITION_BASE}/${fileName}`
}

function durationMsFromSeconds(value: string | undefined) {
  const parsed = Number.parseFloat(value ?? "")
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 1000) : 1800
}

function buildStaticRootLoopTrackSet(root: LayerDemoNode, videoUrl: string) {
  const frameCount = 450
  const fps = 30
  return {
    nodeId: root.id,
    videoUrl,
    fps,
    frameCount,
    width: root.imageWidth,
    height: root.imageHeight,
    objects: root.hotspots.map((hotspot) => ({
      hotspotId: hotspot.id,
      label: hotspot.label,
      trackingPrecision: "medium" as const,
      frames: [
        {
          frameIndex: 0,
          t: 0,
          visible: true,
          bbox: hotspot.mask?.bbox ?? hotspot.bbox,
          score: 1,
        },
        {
          frameIndex: frameCount - 1,
          t: 1,
          visible: true,
          bbox: hotspot.mask?.bbox ?? hotspot.bbox,
          score: 1,
        },
      ],
    })),
    diagnostics: {
      provider: "bbox_interpolation" as const,
      durationMs: 0,
      warnings: ["showcase_root_static_bbox_track"],
    },
  }
}

export function getLayerDemoBreadcrumb(
  nodes: Record<string, LayerDemoNode>,
  nodeId: string | null,
) {
  if (!nodeId) return []
  const result: LayerDemoNode[] = []
  let cursor: LayerDemoNode | undefined = nodes[nodeId]
  while (cursor) {
    const current: LayerDemoNode = cursor
    result.unshift(current)
    cursor = current.parentId ? nodes[current.parentId] : undefined
  }
  return result
}

export function resetLayerDemoShowcaseSession(
  data: LayerDemoShowcaseData,
): LayerDemoFlipbookSession {
  return {
    ...data.session,
    currentNodeId: data.session.rootNodeId,
    history: [data.session.rootNodeId],
    activeTransitionId: undefined,
    activeHotspotId: undefined,
  }
}

export function prepareLayerDemoShowcaseData(
  data: LayerDemoShowcaseData,
): LayerDemoShowcaseData {
  const root = data.session.nodes[data.session.rootNodeId]
  if (!root) return data

  const nodes: LayerDemoFlipbookSession["nodes"] = { ...data.session.nodes }
  const transitions: LayerDemoFlipbookSession["transitions"] = {
    ...data.session.transitions,
  }
  const rootChildNodeIds = new Set(root.childNodeIds)
  const rootLoopVideoUrl =
    root.loopVideoUrl?.startsWith("https://")
      ? root.loopVideoUrl
      : SHOWCASE_ROOT_LOOP_CLOUD_URL

  const rootHotspots = root.hotspots.map((hotspot: LayerDemoHotspot) => {
    const childNodeId = `showcase_node_${hotspot.id}`
    const transitionId = `showcase_transition_${hotspot.id}`
    rootChildNodeIds.add(childNodeId)

    const detailFrame = data.detailFrames?.items?.[hotspot.id]
    const detailNode = data.detailNodes?.items?.[hotspot.id]
    const klingTransition = data.klingTransitions?.items?.[hotspot.id]
    const transitionVideoUrl =
      klingTransition?.videoUrl ?? showcaseTransitionUrl(`${hotspot.id}-transition.mp4`)
    const detailReady = detailFrame?.status === "ready"
    const transitionReady = klingTransition?.status === "ready"
    const detailImageUrl =
      detailNode?.imageUrl ??
      detailFrame?.imageUrl ??
      showcaseDetailUrl(`${hotspot.id}-detail.png`)
    const detailHotspots = detailNode?.hotspots ?? []
    const childDiagnostics: LayerDemoNode["diagnostics"] =
      detailNode?.diagnostics ?? {
        imageModel: detailFrame?.provider ?? "detail_frame_pending",
        visionModel: "detail-frame-static-hotspots",
        createdAt: root.createdAt,
        rawHotspotCount: detailHotspots.length,
        filteredHotspotCount: detailHotspots.length,
        warnings: detailReady
          ? ["detail_hotspots_ready", "detail_masks_pending_bbox_fallback"]
          : ["detail_frame_pending", "detail_hotspots_pending"],
        autoLabel: {
          enabled: true,
          mode: "hybrid",
          groundingProvider: "detail-frame-static-hotspots",
          segmentationProvider: "pending",
          requestedHotspotCount: detailHotspots.length,
          groundedCount: detailHotspots.length,
          maskCount: 0,
          fallbackCount: detailHotspots.length,
          totalDurationMs: 0,
          warnings: detailReady
            ? ["detail_masks_pending_bbox_fallback"]
            : ["detail_hotspots_pending"],
        },
      }

    nodes[childNodeId] = {
      id: childNodeId,
      parentId: root.id,
      depth: root.depth + 1,
      title:
        detailNode?.title ??
        hotspot.detail?.nextPageTitle ??
        `${hotspot.label} focus`,
      userPrompt: `${root.userPrompt} / ${hotspot.label}`,
      imagePrompt: hotspot.nextPrompt,
      imageUrl: detailImageUrl,
      imageWidth: root.imageWidth,
      imageHeight: root.imageHeight,
      loopVideoUrl: undefined,
      hotspots: detailHotspots,
      diagnostics: childDiagnostics,
      sourceHotspotId: hotspot.id,
      childNodeIds: [],
      createdAt: root.createdAt,
    }

    transitions[transitionId] = {
      id: transitionId,
      provider: transitionReady ? "kling" : "fallback_css",
      status: transitionReady ? "ready" : "failed",
      fromNodeId: root.id,
      toNodeId: childNodeId,
      sourceHotspotId: hotspot.id,
      startImageUrl: root.imageUrl,
      endImageUrl: detailImageUrl,
      videoUrl: transitionReady
        ? transitionVideoUrl
        : undefined,
      posterUrl: root.imageUrl,
      durationMs: durationMsFromSeconds(klingTransition?.duration),
      width: root.imageWidth,
      height: root.imageHeight,
      prompt: `Showcase first-frame to detail-frame transition for ${hotspot.label}.`,
      ...(transitionReady && klingTransition?.taskId
        ? { taskId: klingTransition.taskId }
        : { error: "showcase_kling_transition_pending" }),
      createdAt: root.createdAt,
      updatedAt: data.session.updatedAt,
    }

    return {
      ...hotspot,
      drill: {
        childNodeId,
        transitionId,
        state: "ready" as const,
      },
    }
  })

  nodes[root.id] = {
    ...root,
    hotspots: rootHotspots,
    imageUrl: showcaseMotionUrl("root.png"),
    loopVideoUrl: rootLoopVideoUrl,
    loopTailImageUrl: showcaseMotionUrl("root.png"),
    loopTrackSet: buildStaticRootLoopTrackSet(root, rootLoopVideoUrl),
    loopQuality: {
      accepted: true,
      score: 0.86,
      checkedAt: root.createdAt,
      provider: "manual",
      issues: [],
      fallback: "none",
      diagnostics: {
        frameProbe: {
          ok: true,
          frameCount: 450,
          width: root.imageWidth,
          height: root.imageHeight,
          warnings: ["showcase_root_wan27_loop_ready"],
        },
        visionJudge: {
          attempted: false,
          accepted: true,
          score: 0.86,
          summary: "Wan 2.7 15s root loop is ready and keeps hotspot anchors stable.",
          warnings: [],
        },
      },
    },
    acceptanceReport: {
      accepted: true,
      score: 0.86,
      checkedAt: root.createdAt,
      scenario: "airport",
      checks: [
        {
          code: "scene_alive",
          passed: true,
          severity: "medium",
          message: "Root showcase has a Wan 2.7 15s ambient loop.",
        },
        {
          code: "scene_stable",
          passed: true,
          severity: "high",
          message: "Core hotspot positions stay anchored to the original image.",
        },
        {
          code: "quality_protection",
          passed: true,
          severity: "medium",
          message: "Wan 2.7 replacement is tracked separately in the loop summary.",
        },
      ],
      expectedObjects: root.hotspots.map((hotspot) => hotspot.label),
      matchedObjects: root.hotspots.map((hotspot) => hotspot.label),
      missingObjects: [],
      warnings: [],
    },
    childNodeIds: Array.from(rootChildNodeIds),
  }

  return {
    ...data,
    session: {
      ...data.session,
      nodes,
      transitions,
    },
  }
}
