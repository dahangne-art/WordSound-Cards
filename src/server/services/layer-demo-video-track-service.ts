import "server-only"

import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import {
  addTrackSetToSession,
  addTransitionToSession,
  getLayerDemoSessionDir,
} from "@/src/server/services/layer-demo-session-service"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoBox,
  LayerDemoHotspot,
  LayerDemoNode,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

function readPositiveInteger(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function normalizeBox(box: LayerDemoBox): LayerDemoBox {
  const x = clamp01(box.x)
  const y = clamp01(box.y)
  const w = clamp01(box.w)
  const h = clamp01(box.h)
  return {
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
  }
}

function interpolateBox(start: LayerDemoBox, end: LayerDemoBox, ratio: number): LayerDemoBox {
  return normalizeBox({
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
    w: start.w + (end.w - start.w) * ratio,
    h: start.h + (end.h - start.h) * ratio,
  })
}

function boxContour(box: LayerDemoBox) {
  const normalized = normalizeBox(box)
  return [
    { x: normalized.x, y: normalized.y },
    { x: normalized.x + normalized.w, y: normalized.y },
    { x: normalized.x + normalized.w, y: normalized.y + normalized.h },
    { x: normalized.x, y: normalized.y + normalized.h },
  ]
}

function safeId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_")
}

function publicUrlToLocalPath(url: string) {
  if (!url.startsWith("/")) return null
  const clean = url.split("?")[0]?.split("#")[0]
  if (!clean) return null
  return path.join(process.cwd(), "public", ...clean.replace(/^\/+/, "").split("/"))
}

function publicAssetToRelativePath(url: string | undefined) {
  if (!url?.startsWith("/")) return undefined
  const clean = url.split("?")[0]?.split("#")[0]
  return clean ? clean.replace(/^\/+/, "") : undefined
}

function fallbackTrackSet(input: {
  transition: LayerDemoTransition
  hotspot: LayerDemoHotspot
  childNode: LayerDemoNode
  warnings: string[]
  provider?: "mask_interpolation" | "bbox_interpolation"
}): LayerDemoVideoTrackSet {
  const fps = readPositiveInteger("LAYER_DEMO_TRANSITION_TRACK_FPS", 6)
  const durationMs = Math.max(1000, input.transition.durationMs || 2000)
  const frameCount = Math.max(2, Math.ceil((durationMs / 1000) * fps))
  const startBox = normalizeBox(input.hotspot.mask?.bbox ?? input.hotspot.bbox)
  const endBox = normalizeBox(
    input.childNode.hotspots[0]?.mask?.bbox ??
      input.childNode.hotspots[0]?.bbox ??
      {
        x: 0.25,
        y: 0.18,
        w: 0.5,
        h: 0.58,
      },
  )
  const provider =
    input.provider ?? (input.hotspot.mask?.bbox ? "mask_interpolation" : "bbox_interpolation")
  return {
    transitionId: input.transition.id,
    videoUrl: input.transition.videoUrl ?? "",
    fps,
    frameCount,
    width: input.transition.width,
    height: input.transition.height,
    objects: [
      {
        hotspotId: input.hotspot.id,
        label: input.hotspot.label,
        frames: Array.from({ length: frameCount }, (_, index) => {
          const ratio = frameCount <= 1 ? 0 : index / (frameCount - 1)
          const bbox = interpolateBox(startBox, endBox, ratio)
          return {
            frameIndex: index,
            t: ratio,
            visible: true,
            bbox,
            ...(provider === "mask_interpolation" ? { contour: boxContour(bbox) } : {}),
            score: provider === "mask_interpolation" ? 0.45 : 0.3,
          }
        }),
      },
    ],
    diagnostics: {
      provider,
      durationMs: 0,
      warnings: input.warnings,
    },
  }
}

function parseWorkerTrackSet(value: unknown): LayerDemoVideoTrackSet | null {
  const record = value as { results?: unknown } | null
  const result = record?.results as Partial<LayerDemoVideoTrackSet> | null
  if (!result || typeof result.transitionId !== "string") return null
  return {
    transitionId: result.transitionId,
    videoUrl: typeof result.videoUrl === "string" ? result.videoUrl : "",
    fps: typeof result.fps === "number" && Number.isFinite(result.fps) ? result.fps : 6,
    frameCount:
      typeof result.frameCount === "number" && Number.isFinite(result.frameCount)
        ? result.frameCount
        : 0,
    width:
      typeof result.width === "number" && Number.isFinite(result.width)
        ? result.width
        : 1536,
    height:
      typeof result.height === "number" && Number.isFinite(result.height)
        ? result.height
        : 864,
    objects: Array.isArray(result.objects)
      ? result.objects.map((object) => ({
          hotspotId: String(object.hotspotId ?? "object"),
          label: String(object.label ?? "object"),
          frames: Array.isArray(object.frames)
            ? object.frames.map((frame) => ({
                frameIndex: Number(frame.frameIndex) || 0,
                t: clamp01(Number(frame.t) || 0),
                visible: frame.visible !== false,
                bbox: normalizeBox(frame.bbox as LayerDemoBox),
                ...(Array.isArray(frame.contour)
                  ? {
                      contour: frame.contour
                        .map((point) => ({
                          x: clamp01(Number(point.x) || 0),
                          y: clamp01(Number(point.y) || 0),
                        }))
                        .slice(0, 120),
                    }
                  : {}),
                ...(typeof frame.maskUrl === "string" ? { maskUrl: frame.maskUrl } : {}),
                ...(typeof frame.score === "number" ? { score: frame.score } : {}),
              }))
            : [],
        }))
      : [],
    diagnostics: {
      provider:
        result.diagnostics?.provider === "sam2_video" ||
        result.diagnostics?.provider === "mask_interpolation" ||
        result.diagnostics?.provider === "bbox_interpolation"
          ? result.diagnostics.provider
          : "bbox_interpolation",
      durationMs:
        typeof result.diagnostics?.durationMs === "number"
          ? result.diagnostics.durationMs
          : 0,
      warnings: Array.isArray(result.diagnostics?.warnings)
        ? result.diagnostics.warnings.filter(
            (item): item is string => typeof item === "string",
          )
        : [],
    },
  }
}

async function markTransitionReady(input: {
  sessionId: string
  transition: LayerDemoTransition
}) {
  await addTransitionToSession(input.sessionId, {
    ...input.transition,
    status: "ready",
    updatedAt: nowIso(),
  }).catch(() => undefined)
}

export async function trackTransition(input: {
  sessionId: string
  transition: LayerDemoTransition
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
  forceRegenerate?: boolean
}): Promise<LayerDemoVideoTrackSet> {
  const startedAt = Date.now()
  const trackingTransition: LayerDemoTransition = {
    ...input.transition,
    status: "tracking",
    updatedAt: nowIso(),
  }
  await addTransitionToSession(input.sessionId, trackingTransition).catch(() => undefined)

  if (!input.transition.videoUrl) {
    const fallback = fallbackTrackSet({
      transition: input.transition,
      hotspot: input.hotspot,
      childNode: input.childNode,
      warnings: ["transition_video_missing", input.transition.error ?? ""].filter(Boolean),
    })
    fallback.diagnostics.durationMs = Date.now() - startedAt
    await addTrackSetToSession(input.sessionId, fallback)
    await markTransitionReady({
      sessionId: input.sessionId,
      transition: input.transition,
    })
    return fallback
  }

  const localVideoPath = publicUrlToLocalPath(input.transition.videoUrl)
  if (!localVideoPath) {
    const fallback = fallbackTrackSet({
      transition: input.transition,
      hotspot: input.hotspot,
      childNode: input.childNode,
      warnings: ["transition_video_not_local"],
    })
    fallback.diagnostics.durationMs = Date.now() - startedAt
    await addTrackSetToSession(input.sessionId, fallback)
    await markTransitionReady({
      sessionId: input.sessionId,
      transition: input.transition,
    })
    return fallback
  }

  const config = readAutoLabelConfig()
  const fps = readPositiveInteger("LAYER_DEMO_TRANSITION_TRACK_FPS", 6)
  const targetWidth = readPositiveInteger("LAYER_DEMO_TRANSITION_TRACK_WIDTH", 768)
  const timeoutMs = readPositiveInteger(
    "LAYER_DEMO_TRANSITION_TRACK_TIMEOUT_MS",
    180_000,
  )
  const workDir = path.join(
    getLayerDemoSessionDir(input.sessionId),
    "track-work",
    safeId(input.transition.id),
  )
  const framesDir = path.join(workDir, "frames")
  const extractOutputPath = path.join(workDir, "extract-output.json")
  const workerInputPath = path.join(workDir, "track-input.json")
  const workerOutputPath = path.join(workDir, "track-output.json")
  await mkdir(workDir, { recursive: true })

  const extract = await runPythonWorker({
    pythonPath: config.pythonPath,
    args: [
      "scripts/autolabel/video_frame_extract.py",
      "--video",
      path.relative(process.cwd(), localVideoPath).replace(/\\/g, "/"),
      "--output-dir",
      path.relative(process.cwd(), framesDir).replace(/\\/g, "/"),
      "--fps",
      String(fps),
      "--target-width",
      String(targetWidth),
      "--output",
      path.relative(process.cwd(), extractOutputPath).replace(/\\/g, "/"),
    ],
    timeoutMs: Math.min(timeoutMs, 120_000),
  })
  if (!extract.ok) {
    const fallback = fallbackTrackSet({
      transition: input.transition,
      hotspot: input.hotspot,
      childNode: input.childNode,
      warnings: [`frame_extract_failed:${extract.error ?? "unknown"}`],
    })
    fallback.diagnostics.durationMs = Date.now() - startedAt
    await addTrackSetToSession(input.sessionId, fallback)
    await markTransitionReady({
      sessionId: input.sessionId,
      transition: input.transition,
    })
    return fallback
  }

  const extractOutput = JSON.parse(await readFile(extractOutputPath, "utf8")) as {
    frameCount?: number
    width?: number
    height?: number
    warnings?: string[]
  }
  const workerInput = {
    transitionId: input.transition.id,
    videoPath: path.relative(process.cwd(), localVideoPath).replace(/\\/g, "/"),
    videoUrl: input.transition.videoUrl,
    framesDir: path.relative(process.cwd(), framesDir).replace(/\\/g, "/"),
    fps,
    frameCount: extractOutput.frameCount,
    width: input.transition.width || extractOutput.width || input.parentNode.imageWidth,
    height: input.transition.height || extractOutput.height || input.parentNode.imageHeight,
    targetWidth,
    model: {
      id: "sam2_hiera_tiny",
      checkpointPath: "models/sam2/sam2.1_hiera_tiny.pt",
      configPath: "models/sam2/sam2.1_hiera_t.yaml",
    },
    objects: [
      {
        hotspotId: input.hotspot.id,
        label: input.hotspot.label,
        startMaskPath: publicAssetToRelativePath(input.hotspot.mask?.maskUrl),
        startBox: input.hotspot.mask?.bbox ?? input.hotspot.bbox,
        endBox:
          input.childNode.hotspots[0]?.mask?.bbox ??
          input.childNode.hotspots[0]?.bbox ??
          input.hotspot.bbox,
      },
    ],
  }
  await writeFile(workerInputPath, JSON.stringify(workerInput, null, 2), "utf8")
  const worker = await runPythonWorker({
    pythonPath: config.pythonPath,
    args: [
      "scripts/autolabel/sam2_video_track.py",
      "--input",
      path.relative(process.cwd(), workerInputPath).replace(/\\/g, "/"),
      "--output",
      path.relative(process.cwd(), workerOutputPath).replace(/\\/g, "/"),
    ],
    timeoutMs,
  })
  if (!worker.ok) {
    const fallback = fallbackTrackSet({
      transition: input.transition,
      hotspot: input.hotspot,
      childNode: input.childNode,
      warnings: [
        ...(extractOutput.warnings ?? []),
        `sam2_video_worker_failed:${worker.error ?? "unknown"}`,
      ],
    })
    fallback.diagnostics.durationMs = Date.now() - startedAt
    await addTrackSetToSession(input.sessionId, fallback)
    await markTransitionReady({
      sessionId: input.sessionId,
      transition: input.transition,
    })
    return fallback
  }

  const output = JSON.parse(await readFile(workerOutputPath, "utf8")) as unknown
  const trackSet = parseWorkerTrackSet(output)
  if (!trackSet || !trackSet.objects.length || !trackSet.objects[0]?.frames.length) {
    const fallback = fallbackTrackSet({
      transition: input.transition,
      hotspot: input.hotspot,
      childNode: input.childNode,
      warnings: [...(extractOutput.warnings ?? []), "track_output_empty"],
    })
    fallback.diagnostics.durationMs = Date.now() - startedAt
    await addTrackSetToSession(input.sessionId, fallback)
    await markTransitionReady({
      sessionId: input.sessionId,
      transition: input.transition,
    })
    return fallback
  }

  trackSet.diagnostics.warnings = [
    ...(extractOutput.warnings ?? []),
    ...trackSet.diagnostics.warnings,
  ]
  trackSet.diagnostics.durationMs = Date.now() - startedAt
  await addTrackSetToSession(input.sessionId, trackSet)
  await markTransitionReady({
    sessionId: input.sessionId,
    transition: input.transition,
  })
  return trackSet
}
