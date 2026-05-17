import "server-only"

import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import {
  addLoopTrackSetToNode,
  addNodeToSession,
  getLayerDemoSessionDir,
} from "@/src/server/services/layer-demo-session-service"
import type {
  LayerDemoBox,
  LayerDemoHotspot,
  LayerDemoLoopTrackSet,
  LayerDemoNode,
  LayerDemoNodeMotionPlan,
  LayerDemoVideoTrackFrame,
} from "@/types/layer-demo"

function readPositiveInteger(name: string, fallback: number, min = 1, max = 120) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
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

function interpolateBox(start: LayerDemoBox, end: LayerDemoBox, ratio: number) {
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

function publicUrlToLocalPath(url: string | undefined) {
  if (!url?.startsWith("/")) return null
  const clean = url.split("?")[0]?.split("#")[0]
  if (!clean) return null
  return path.join(process.cwd(), "public", ...clean.replace(/^\/+/, "").split("/"))
}

function publicAssetToRelativePath(url: string | undefined) {
  if (!url?.startsWith("/")) return undefined
  const clean = url.split("?")[0]?.split("#")[0]
  return clean ? clean.replace(/^\/+/, "") : undefined
}

function safeId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_")
}

function hotspotBox(hotspot: LayerDemoHotspot) {
  return normalizeBox(hotspot.mask?.bbox ?? hotspot.bbox)
}

function motionForHotspot(
  hotspot: LayerDemoHotspot,
  motionPlan: LayerDemoNodeMotionPlan | undefined,
) {
  return motionPlan?.objectMotions.find((motion) => motion.hotspotId === hotspot.id)
}

function shiftedEndBox(input: {
  hotspot: LayerDemoHotspot
  motionPlan?: LayerDemoNodeMotionPlan
}) {
  const start = hotspotBox(input.hotspot)
  const motion = motionForHotspot(input.hotspot, input.motionPlan)
  const drift = Math.min(0.04, Math.max(0.004, motion?.bboxDriftLimit ?? 0.012))
  const seed = Array.from(input.hotspot.id).reduce(
    (total, char) => total + char.charCodeAt(0),
    0,
  )
  const dx = (((seed % 5) - 2) / 2) * drift * 0.45
  const dy = ((((Math.floor(seed / 5) % 5) - 2) / 2) * drift * 0.35)
  return normalizeBox({
    ...start,
    x: start.x + dx,
    y: start.y + dy,
  })
}

function fallbackLoopTrackSet(input: {
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  warnings: string[]
  provider?: LayerDemoLoopTrackSet["diagnostics"]["provider"]
  durationMs?: number
}): LayerDemoLoopTrackSet {
  const fps = readPositiveInteger("LAYER_DEMO_LOOP_TRACK_FPS", 8, 2, 30)
  const durationSec = input.motionPlan?.loopDurationSec ?? 5
  const frameCount = Math.max(2, Math.round(durationSec * fps))
  const provider = input.provider ?? "bbox_interpolation"
  const learnableHotspots = input.node.hotspots.filter((hotspot) => hotspot.confidence >= 0.25)
  return {
    nodeId: input.node.id,
    videoUrl: input.node.loopVideoUrl ?? "",
    fps,
    frameCount,
    width: input.node.imageWidth || 1536,
    height: input.node.imageHeight || 864,
    objects: learnableHotspots.map((hotspot) => {
      const startBox = hotspotBox(hotspot)
      const endBox = shiftedEndBox({
        hotspot,
        motionPlan: input.motionPlan,
      })
      const precision: "medium" | "low" =
        provider === "mask_anchor" || !hotspot.mask?.bbox ? "low" : "medium"
      const frames: LayerDemoVideoTrackFrame[] = Array.from(
        { length: frameCount },
        (_, index) => {
          const t = frameCount <= 1 ? 0 : index / (frameCount - 1)
          const wave = 0.5 - Math.cos(t * Math.PI * 2) / 2
          const bbox = interpolateBox(startBox, endBox, wave)
          return {
            frameIndex: index,
            t,
            visible: true,
            bbox,
            contour: hotspot.mask?.contour?.length ? hotspot.mask.contour : boxContour(bbox),
            score: precision === "medium" ? 0.58 : 0.38,
          }
        },
      )
      return {
        hotspotId: hotspot.id,
        label: hotspot.label,
        trackingPrecision: precision,
        frames,
      }
    }),
    diagnostics: {
      provider,
      durationMs: input.durationMs ?? 0,
      warnings: input.warnings,
    },
  }
}

function parseWorkerLoopTrackSet(input: {
  node: LayerDemoNode
  value: unknown
  fallbackWarnings: string[]
}): LayerDemoLoopTrackSet | null {
  const record = input.value as { results?: unknown } | null
  const result = record?.results as Partial<{
    transitionId: string
    videoUrl: string
    fps: number
    frameCount: number
    width: number
    height: number
    objects: Array<{
      hotspotId?: unknown
      label?: unknown
      frames?: Array<{
        frameIndex?: unknown
        t?: unknown
        visible?: unknown
        bbox?: LayerDemoBox
        contour?: Array<{ x: unknown; y: unknown }>
        score?: unknown
      }>
    }>
    diagnostics?: {
      provider?: string
      durationMs?: number
      warnings?: string[]
    }
  }> | null
  if (!result?.objects?.length) return null
  const provider =
    result.diagnostics?.provider === "sam2_video"
      ? "sam2_video"
      : result.diagnostics?.provider === "mask_interpolation"
        ? "mask_interpolation"
        : "bbox_interpolation"
  return {
    nodeId: input.node.id,
    videoUrl: typeof result.videoUrl === "string" ? result.videoUrl : input.node.loopVideoUrl ?? "",
    fps: typeof result.fps === "number" && Number.isFinite(result.fps) ? result.fps : 8,
    frameCount:
      typeof result.frameCount === "number" && Number.isFinite(result.frameCount)
        ? result.frameCount
        : 0,
    width:
      typeof result.width === "number" && Number.isFinite(result.width)
        ? result.width
        : input.node.imageWidth || 1536,
    height:
      typeof result.height === "number" && Number.isFinite(result.height)
        ? result.height
        : input.node.imageHeight || 864,
    objects: result.objects
      .map((object) => {
        const frames = Array.isArray(object.frames)
          ? object.frames.map((frame) => ({
              frameIndex: Number(frame.frameIndex) || 0,
              t: clamp01(Number(frame.t) || 0),
              visible: frame.visible !== false,
              bbox: normalizeBox(frame.bbox ?? { x: 0, y: 0, w: 0, h: 0 }),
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
              ...(typeof frame.score === "number" ? { score: frame.score } : {}),
            }))
          : []
        if (!frames.length) return null
        return {
          hotspotId: String(object.hotspotId ?? "object"),
          label: String(object.label ?? "object"),
          trackingPrecision: provider === "sam2_video" ? "high" as const : "medium" as const,
          frames,
        }
      })
      .filter((object): object is NonNullable<typeof object> => Boolean(object)),
    diagnostics: {
      provider,
      durationMs:
        typeof result.diagnostics?.durationMs === "number"
          ? result.diagnostics.durationMs
          : 0,
      warnings: [
        ...input.fallbackWarnings,
        ...(Array.isArray(result.diagnostics?.warnings)
          ? result.diagnostics.warnings.filter(
              (warning): warning is string => typeof warning === "string",
            )
          : []),
      ],
    },
  }
}

function ensureAllHotspotsTracked(input: {
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  trackSet: LayerDemoLoopTrackSet
}) {
  const existingIds = new Set(input.trackSet.objects.map((object) => object.hotspotId))
  const missingHotspots = input.node.hotspots.filter(
    (hotspot) => hotspot.confidence >= 0.25 && !existingIds.has(hotspot.id),
  )
  if (!missingHotspots.length) return input.trackSet
  const fallback = fallbackLoopTrackSet({
    node: {
      ...input.node,
      hotspots: missingHotspots,
    },
    motionPlan: input.motionPlan,
    warnings: ["loop_track_missing_objects_filled"],
    provider: "mask_anchor",
  })
  return {
    ...input.trackSet,
    objects: [...input.trackSet.objects, ...fallback.objects],
    diagnostics: {
      ...input.trackSet.diagnostics,
      warnings: [
        ...input.trackSet.diagnostics.warnings,
        "loop_track_missing_objects_filled",
      ],
    },
  }
}

export async function trackLayerDemoNodeLoop(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
}): Promise<{
  session: Awaited<ReturnType<typeof addLoopTrackSetToNode>>
  node: LayerDemoNode
  loopTrackSet: LayerDemoLoopTrackSet
}> {
  const startedAt = Date.now()
  const motionPlan = input.motionPlan ?? input.node.motionPlan
  const localVideoPath = publicUrlToLocalPath(input.node.loopVideoUrl)
  let trackSet: LayerDemoLoopTrackSet | null = null
  const warnings: string[] = []

  if (!input.node.loopVideoUrl) {
    warnings.push("loop_video_missing")
  } else if (!localVideoPath) {
    warnings.push("loop_video_not_local")
  }

  if (localVideoPath) {
    const config = readAutoLabelConfig()
    const fps = readPositiveInteger("LAYER_DEMO_LOOP_TRACK_FPS", 8, 2, 30)
    const targetWidth = readPositiveInteger("LAYER_DEMO_LOOP_TRACK_WIDTH", 768, 320, 1536)
    const timeoutMs = readPositiveInteger(
      "LAYER_DEMO_LOOP_TRACK_TIMEOUT_MS",
      180_000,
      30_000,
      900_000,
    )
    const workDir = path.join(
      getLayerDemoSessionDir(input.sessionId),
      "loop-track-work",
      safeId(input.node.id),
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
      warnings.push(`loop_frame_extract_failed:${extract.error ?? "unknown"}`)
    } else {
      const extractOutput = JSON.parse(await readFile(extractOutputPath, "utf8")) as {
        frameCount?: number
        width?: number
        height?: number
        warnings?: string[]
      }
      warnings.push(...(extractOutput.warnings ?? []))
      const objects = input.node.hotspots
        .filter((hotspot) => hotspot.confidence >= 0.25)
        .map((hotspot) => ({
          hotspotId: hotspot.id,
          label: hotspot.label,
          startMaskPath: publicAssetToRelativePath(hotspot.mask?.maskUrl),
          startBox: hotspot.mask?.bbox ?? hotspot.bbox,
          endBox: shiftedEndBox({
            hotspot,
            motionPlan,
          }),
        }))
      const workerInput = {
        transitionId: input.node.id,
        videoPath: path.relative(process.cwd(), localVideoPath).replace(/\\/g, "/"),
        videoUrl: input.node.loopVideoUrl,
        framesDir: path.relative(process.cwd(), framesDir).replace(/\\/g, "/"),
        fps,
        frameCount: extractOutput.frameCount,
        width: input.node.imageWidth || extractOutput.width || 1536,
        height: input.node.imageHeight || extractOutput.height || 864,
        targetWidth,
        model: {
          id: "sam2_hiera_tiny",
          checkpointPath: "models/sam2/sam2.1_hiera_tiny.pt",
          configPath: "models/sam2/sam2.1_hiera_t.yaml",
        },
        maxObjects: readPositiveInteger("LAYER_DEMO_LOOP_TRACK_MAX_OBJECTS", 8, 1, 16),
        objects,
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
        warnings.push(`loop_sam2_worker_failed:${worker.error ?? "unknown"}`)
      } else {
        const output = JSON.parse(await readFile(workerOutputPath, "utf8")) as unknown
        trackSet = parseWorkerLoopTrackSet({
          node: input.node,
          value: output,
          fallbackWarnings: warnings,
        })
      }
    }
  }

  if (!trackSet || !trackSet.objects.length) {
    trackSet = fallbackLoopTrackSet({
      node: input.node,
      motionPlan,
      warnings,
      provider: input.node.hotspots.some((hotspot) => hotspot.mask?.bbox)
        ? "mask_interpolation"
        : "bbox_interpolation",
      durationMs: Date.now() - startedAt,
    })
  }

  trackSet = ensureAllHotspotsTracked({
    node: input.node,
    motionPlan,
    trackSet,
  })
  trackSet.diagnostics.durationMs = Date.now() - startedAt
  const trackSetPath = path.join(
    getLayerDemoSessionDir(input.sessionId),
    "loop-tracks",
    `${safeId(input.node.id)}.json`,
  )
  await mkdir(path.dirname(trackSetPath), { recursive: true })
  await writeFile(trackSetPath, JSON.stringify(trackSet, null, 2), "utf8")

  const node: LayerDemoNode = {
    ...input.node,
    loopTrackSet: trackSet,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [
        ...input.node.diagnostics.warnings.filter(
          (warning) =>
            warning !== "loop_track_queued" &&
            warning !== "loop_track_ready" &&
            warning !== "loop_tracking_precision_low",
        ),
        "loop_track_ready",
        ...(trackSet.objects.some((object) => object.trackingPrecision === "low")
          ? ["loop_tracking_precision_low"]
          : []),
      ],
    },
  }
  await addNodeToSession(input.sessionId, node)
  const session = await addLoopTrackSetToNode({
    sessionId: input.sessionId,
    nodeId: input.node.id,
    trackSet,
  })
  return {
    session,
    node,
    loopTrackSet: trackSet,
  }
}
