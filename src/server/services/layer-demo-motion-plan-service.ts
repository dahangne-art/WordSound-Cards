import "server-only"

import { randomUUID } from "node:crypto"

import { addNodeToSession } from "@/src/server/services/layer-demo-session-service"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoHotspot,
  LayerDemoNode,
  LayerDemoNodeMotionPlan,
} from "@/types/layer-demo"

type MotionPreset = {
  match: string[]
  motion: string
  intensity: number
  bboxDriftLimit: number
  labelBehavior: LayerDemoNodeMotionPlan["objectMotions"][number]["labelBehavior"]
  trackingRequired: boolean
}

const OBJECT_MOTION_PRESETS: MotionPreset[] = [
  {
    match: ["globe", "earth", "planet"],
    motion: "rotate a few degrees slowly while staying inside its original position",
    intensity: 0.35,
    bboxDriftLimit: 0.035,
    labelBehavior: "follow_contour_center",
    trackingRequired: true,
  },
  {
    match: ["clock", "watch"],
    motion: "tick the second hand gently without moving the clock body",
    intensity: 0.24,
    bboxDriftLimit: 0.012,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
  {
    match: ["book", "books", "notebook"],
    motion: "shimmer the page edges softly without changing the book position",
    intensity: 0.2,
    bboxDriftLimit: 0.015,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
  {
    match: ["apple", "fruit"],
    motion: "add a soft highlight glint across the surface",
    intensity: 0.18,
    bboxDriftLimit: 0.012,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
  {
    match: ["blackboard", "board", "whiteboard"],
    motion: "let chalk texture and edge highlights shimmer very subtly",
    intensity: 0.18,
    bboxDriftLimit: 0.01,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
  {
    match: ["window", "cloud", "curtain"],
    motion: "drift the outside clouds or curtain slightly while keeping the window frame locked",
    intensity: 0.16,
    bboxDriftLimit: 0.018,
    labelBehavior: "follow_bbox",
    trackingRequired: false,
  },
  {
    match: ["passport", "boarding pass", "ticket", "card"],
    motion: "add a small highlight sweep while keeping the document flat and readable",
    intensity: 0.18,
    bboxDriftLimit: 0.012,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
  {
    match: ["luggage", "suitcase", "bag"],
    motion: "add a tiny handle or surface highlight movement without shifting the bag",
    intensity: 0.2,
    bboxDriftLimit: 0.018,
    labelBehavior: "follow_bbox",
    trackingRequired: true,
  },
  {
    match: ["screen", "sign", "display"],
    motion: "add a very soft screen glow pulse without adding new text",
    intensity: 0.16,
    bboxDriftLimit: 0.01,
    labelBehavior: "follow_bbox",
    trackingRequired: true,
  },
  {
    match: ["menu", "dish", "plate", "cup", "drink", "bill"],
    motion: "add soft highlight or steam-like micro motion while keeping the object in place",
    intensity: 0.2,
    bboxDriftLimit: 0.016,
    labelBehavior: "follow_mask_anchor",
    trackingRequired: true,
  },
]

function normalizedLabel(hotspot: LayerDemoHotspot) {
  return [
    hotspot.label,
    hotspot.zhLabel,
    hotspot.groundingPhrase,
    hotspot.learningOverlay?.enName,
    hotspot.category,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
}

function hotspotArea(hotspot: LayerDemoHotspot) {
  const box = hotspot.mask?.bbox ?? hotspot.bbox
  return Math.max(0, box.w) * Math.max(0, box.h)
}

function findPreset(hotspot: LayerDemoHotspot) {
  const label = normalizedLabel(hotspot)
  return (
    OBJECT_MOTION_PRESETS.find((preset) =>
      preset.match.some((token) => label.includes(token)),
    ) ?? {
      match: [],
      motion: "breathe with a soft light or texture change while staying in the same place",
      intensity: 0.14,
      bboxDriftLimit: 0.012,
      labelBehavior: hotspot.mask?.contour?.length
        ? "follow_contour_center"
        : hotspot.mask?.bbox
          ? "follow_mask_anchor"
          : "follow_bbox",
      trackingRequired: true,
    }
  )
}

function learnableHotspots(node: LayerDemoNode) {
  return node.hotspots
    .filter((hotspot) => hotspot.confidence >= 0.25)
    .filter((hotspot) => hotspotArea(hotspot) >= 0.001)
    .slice(0, 8)
}

function globalMotionForNode(node: LayerDemoNode) {
  const labelText = node.hotspots.map((hotspot) => normalizedLabel(hotspot)).join(" ")
  const motions: LayerDemoNodeMotionPlan["globalMotion"] = [
    {
      target: "scene lighting",
      motion: "use an extremely soft warm light breathing effect that does not move objects",
      intensity: 0.08,
    },
  ]
  if (labelText.includes("window") || labelText.includes("cloud")) {
    motions.push({
      target: "window background",
      motion: "let distant clouds drift slightly outside the window without moving the frame",
      intensity: 0.12,
    })
  }
  return motions
}

export async function createLayerDemoNodeMotionPlan(input: {
  sessionId: string
  node: LayerDemoNode
}): Promise<{
  session: Awaited<ReturnType<typeof addNodeToSession>>
  node: LayerDemoNode
  motionPlan: LayerDemoNodeMotionPlan
}> {
  const hotspots = learnableHotspots(input.node)
  const motionPlan: LayerDemoNodeMotionPlan = {
    id: `ldmp_${randomUUID()}`,
    provider: "rule_preset",
    version: "page_motion_v1",
    motionStyle: hotspots.length ? "subtle_loop" : "ambient_only",
    cameraPolicy: "locked",
    loopDurationSec: 5,
    globalMotion: globalMotionForNode(input.node),
    objectMotions: hotspots.map((hotspot) => {
      const preset = findPreset(hotspot)
      return {
        hotspotId: hotspot.id,
        label: hotspot.label,
        motion: preset.motion,
        intensity: preset.intensity,
        trackingRequired: preset.trackingRequired,
        bboxDriftLimit: preset.bboxDriftLimit,
        labelBehavior: preset.labelBehavior,
      }
    }),
    labelPolicy: {
      mode: "always_follow_track",
      maxLabelDrift: 0.06,
      avoidOcclusion: true,
      connector: "short_line",
    },
    negativeRules: [
      "no camera zoom",
      "no camera shake",
      "no object relocation",
      "no new text overlays",
      "no subtitles",
      "no watermarks",
      "no arrows or red boxes",
      "no new unrelated objects",
      "no face changes",
      "no strong deformation",
      "keep all learnable objects inside their original bounding boxes",
    ],
    createdAt: nowIso(),
  }
  const node: LayerDemoNode = {
    ...input.node,
    motionPlan,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [
        ...input.node.diagnostics.warnings.filter(
          (warning) =>
            warning !== "motion_plan_queued" && warning !== "motion_plan_ready",
        ),
        "motion_plan_ready",
      ],
    },
  }
  const session = await addNodeToSession(input.sessionId, node)
  return {
    session,
    node,
    motionPlan,
  }
}
