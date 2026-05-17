import "server-only"

import { randomUUID } from "node:crypto"
import path from "node:path"
import { readFile } from "node:fs/promises"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import { buildLayerDemoTransitionPrompt } from "@/src/server/integrations/ai/layer-demo-drilldown-prompts"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import {
  generateImageToVideo,
  readPreferredImageToVideoProvider,
} from "@/src/server/integrations/video/image-to-video"
import {
  addTransitionToSession,
  findTransitionByNodes,
  readLayerDemoSession,
} from "@/src/server/services/layer-demo-session-service"
import { beijingYearMonth, nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
  LayerDemoTransition,
} from "@/types/layer-demo"

function transitionDurationMs() {
  const duration =
    Number.parseInt(
      process.env.LAYER_DEMO_VIDEO_DURATION ??
        process.env.WAN_VIDEO_DURATION ??
        process.env.KLING_VIDEO_DURATION ??
        "5",
      10,
    ) || 5
  return Math.max(1, duration) * 1000
}

function publicTransitionPath(
  transitionId: string,
  storage?: {
    directorySegments?: string[]
  },
) {
  const { year, month } = beijingYearMonth()
  const fileName = `${transitionId}.mp4`
  const directorySegments = storage?.directorySegments ?? [
    "uploads",
    "layer-demo-transitions",
    year,
    month,
  ]
  const relativeDir = path.join(...directorySegments)
  const publicRoot = path.join(process.cwd(), "public")
  const outputPath = path.resolve(publicRoot, relativeDir, fileName)
  if (!outputPath.startsWith(path.resolve(publicRoot) + path.sep)) {
    throw new Error("invalid transition output path")
  }
  return {
    outputPath,
    videoUrl: `/${relativeDir.replace(/\\/g, "/")}/${fileName}`,
  }
}

async function writePublicImageForTransition(input: {
  transitionId: string
  imageUrl: string
  role: "start" | "end"
}) {
  const asset = await resolveImageAsset(input.imageUrl)
  const { year, month } = beijingYearMonth()
  const ext = asset.mediaType.includes("jpeg") || asset.mediaType.includes("jpg") ? "jpg" : "png"
  const outputPath = path.join(
    process.cwd(),
    ".next",
    "layer-demo-transition-inputs",
    year,
    month,
    `${input.transitionId}-${input.role}.${ext}`,
  )
  await import("node:fs/promises").then(async (fs) => {
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await fs.writeFile(outputPath, asset.buffer)
  })
  return outputPath
}

async function createLocalFallbackVideo(input: {
  transition: LayerDemoTransition
  error: string
  storage?: {
    directorySegments?: string[]
  }
}) {
  const config = readAutoLabelConfig()
  const target = publicTransitionPath(input.transition.id, input.storage)
  const workDir = path.join(
    process.cwd(),
    ".next",
    "layer-demo-transition-inputs",
    input.transition.id,
  )
  const summaryPath = path.join(workDir, "local-transition-output.json")
  const startPath = await writePublicImageForTransition({
    transitionId: input.transition.id,
    imageUrl: input.transition.startImageUrl,
    role: "start",
  })
  const endPath = await writePublicImageForTransition({
    transitionId: input.transition.id,
    imageUrl: input.transition.endImageUrl,
    role: "end",
  })
  const result = await runPythonWorker({
    pythonPath: config.pythonPath,
    args: [
      "scripts/autolabel/create_transition_video.py",
      "--start",
      path.relative(process.cwd(), startPath).replace(/\\/g, "/"),
      "--end",
      path.relative(process.cwd(), endPath).replace(/\\/g, "/"),
      "--output",
      path.relative(process.cwd(), target.outputPath).replace(/\\/g, "/"),
      "--duration-ms",
      String(input.transition.durationMs || 2000),
      "--fps",
      "12",
      "--width",
      String(input.transition.width || 1536),
      "--height",
      String(input.transition.height || 864),
      "--summary",
      path.relative(process.cwd(), summaryPath).replace(/\\/g, "/"),
    ],
    timeoutMs: 120_000,
  })
  if (!result.ok) {
    return {
      transition: {
        ...input.transition,
        error: input.error.slice(0, 180),
      },
      warnings: [`local_transition_video_failed:${result.error ?? "unknown"}`],
    }
  }
  await readFile(summaryPath, "utf8").catch(() => "")
  return {
    transition: {
      ...input.transition,
      videoUrl: target.videoUrl,
      error: input.error.slice(0, 180),
    },
    warnings: [] as string[],
  }
}

async function persistTransition(
  sessionId: string,
  transition: LayerDemoTransition,
) {
  const session = await addTransitionToSession(sessionId, transition)
  return {
    session,
    transition,
  }
}

function createBaseTransition(input: {
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
  provider: LayerDemoTransition["provider"]
  status: LayerDemoTransition["status"]
  prompt: string
  error?: string
}): LayerDemoTransition {
  const now = nowIso()
  return {
    id: `ldt_${randomUUID()}`,
    provider: input.provider,
    status: input.status,
    fromNodeId: input.parentNode.id,
    toNodeId: input.childNode.id,
    sourceHotspotId: input.hotspot.id,
    startImageUrl: input.parentNode.imageUrl,
    endImageUrl: input.childNode.imageUrl,
    durationMs: transitionDurationMs(),
    width: input.parentNode.imageWidth,
    height: input.parentNode.imageHeight,
    prompt: input.prompt,
    ...(input.error ? { error: input.error } : {}),
    createdAt: now,
    updatedAt: now,
  }
}

async function toFallbackTransition(input: {
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
  prompt: string
  error: string
  storage?: {
    directorySegments?: string[]
  }
}) {
  const transition = createBaseTransition({
    parentNode: input.parentNode,
    childNode: input.childNode,
    hotspot: input.hotspot,
    provider: "fallback_css",
    status: "ready",
    prompt: input.prompt,
    error: input.error.slice(0, 180),
  })
  const localVideo = await createLocalFallbackVideo({
    transition,
    error: input.error,
    storage: input.storage,
  }).catch((error) => ({
    transition,
    warnings: [
      `local_transition_video_exception:${
        error instanceof Error ? error.message.slice(0, 120) : "unknown"
      }`,
    ],
  }))
  return {
    ...localVideo.transition,
    ...(localVideo.warnings.length
      ? {
          error: `${input.error.slice(0, 120)}; ${localVideo.warnings[0]}`,
        }
      : {}),
  }
}

export async function generateTransition(input: {
  sessionId: string
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
  promptOverride?: string
  forceRegenerate?: boolean
  storage?: {
    directorySegments?: string[]
  }
}): Promise<{
  session: LayerDemoFlipbookSession
  transition: LayerDemoTransition
  cached: boolean
}> {
  const session = await readLayerDemoSession(input.sessionId)
  if (!input.forceRegenerate) {
    const cachedTransition = findTransitionByNodes(
      session,
      input.parentNode.id,
      input.childNode.id,
    )
    if (cachedTransition) {
      return {
        session,
        transition: cachedTransition,
        cached: true,
      }
    }
  }

  const prompt =
    input.promptOverride ??
    buildLayerDemoTransitionPrompt({
      parentNode: input.parentNode,
      childNode: input.childNode,
      hotspot: input.hotspot,
    })
  let transition = createBaseTransition({
    parentNode: input.parentNode,
    childNode: input.childNode,
    hotspot: input.hotspot,
    provider: readPreferredImageToVideoProvider(),
    status: "queued",
    prompt,
  })
  await persistTransition(input.sessionId, transition)

  try {
    transition = {
      ...transition,
      status: "submitting",
      updatedAt: nowIso(),
    }
    await persistTransition(input.sessionId, transition)
    const target = publicTransitionPath(transition.id, input.storage)
    const video = await generateImageToVideo({
      startImageUrl: input.parentNode.imageUrl,
      endImageUrl: input.childNode.imageUrl,
      prompt,
      outputPath: target.outputPath,
      preferredProvider: transition.provider === "kling" ? "kling" : "wan",
    })
    transition = {
      ...transition,
      provider: video.provider,
      taskId: video.taskId,
      status: "ready",
      videoUrl: target.videoUrl,
      updatedAt: nowIso(),
    }
    const persisted = await persistTransition(input.sessionId, transition)
    return {
      ...persisted,
      cached: false,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "transition_video_failed"
    const fallback = await toFallbackTransition({
      parentNode: input.parentNode,
      childNode: input.childNode,
      hotspot: input.hotspot,
      prompt,
      error: message,
      storage: input.storage,
    })
    const persisted = await persistTransition(input.sessionId, fallback)
    return {
      ...persisted,
      cached: false,
    }
  }
}
