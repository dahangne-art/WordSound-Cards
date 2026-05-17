import "server-only"

import path from "node:path"
import { readFile } from "node:fs/promises"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { generateImageToVideo } from "@/src/server/integrations/video/image-to-video"
import { generateOpenFlipbookImage } from "@/src/server/openflipbook/image-service"
import {
  addNodeToSession,
  getLayerDemoSessionDir,
} from "@/src/server/services/layer-demo-session-service"
import { beijingYearMonth } from "@/src/server/utils/time"
import type { LayerDemoNode, LayerDemoNodeMotionPlan } from "@/types/layer-demo"

function motionLines(motionPlan: LayerDemoNodeMotionPlan | undefined) {
  if (!motionPlan) return []
  return [
    ...motionPlan.objectMotions.map(
      (motion) =>
        `- ${motion.label}: ${motion.motion}; intensity ${motion.intensity}; keep bbox drift under ${motion.bboxDriftLimit}`,
    ),
    ...motionPlan.globalMotion.map(
      (motion) =>
        `- ${motion.target}: ${motion.motion}; intensity ${motion.intensity}`,
    ),
  ]
}

function negativeRuleLines(motionPlan: LayerDemoNodeMotionPlan | undefined) {
  return (
    motionPlan?.negativeRules.map((rule) => `- ${rule}`) ?? [
      "- no camera zoom",
      "- no object relocation",
      "- no new text overlays",
      "- no new objects",
      "- no watermarks",
    ]
  )
}

function buildLoopTailPrompt(node: LayerDemoNode, motionPlan?: LayerDemoNodeMotionPlan) {
  const motions = motionLines(motionPlan)
  return [
    "Create the end frame for a seamless looping educational English-learning illustration.",
    "",
    `Current page topic: ${node.title || node.userPrompt}`,
    `Original page prompt: ${node.imagePrompt}`,
    "",
    "Keep the same 16:9 scene, same camera, same object positions, same warm children's textbook illustration style.",
    "Change only the tiny motion details listed below. If a listed object is not visible, do not invent it.",
    ...(motions.length
      ? motions
      : [
          "- globe rotates a few degrees, clock hands move slightly, curtains or leaves shift gently, chalk highlights shimmer softly",
          "- books, desk, chair, apple, blackboard, and major objects remain in place",
        ]),
    "- preserve all hotspot positions enough for labels and clicks to remain accurate",
    "",
    "Strict negative rules:",
    ...negativeRuleLines(motionPlan),
    "- avoid camera movement; use object-level micro motion",
  ].join("\n")
}

function buildLoopVideoPrompt(node: LayerDemoNode, motionPlan?: LayerDemoNodeMotionPlan) {
  const motions = motionLines(motionPlan)
  return [
    "A seamless short loop for a children's interactive English learning page.",
    `Page: ${node.title || node.userPrompt}`,
    `Camera policy: ${motionPlan?.cameraPolicy ?? "locked"}.`,
    `Duration target: ${motionPlan?.loopDurationSec ?? 5} seconds.`,
    "Animate subtle object-level motion only, based on these motion directions:",
    ...(motions.length
      ? motions
      : [
          "- slight globe spin, clock tick, light shimmer, small plant or paper movement",
        ]),
    "The page should feel alive but remain readable and clickable.",
    "Keep the camera locked and preserve the location of learnable objects so word labels can stay attached.",
    "The loop must return naturally to the first frame.",
    "Strict negative rules:",
    ...negativeRuleLines(motionPlan),
    "No hard cuts, no new text, no UI overlay, no zoom, no camera shake.",
  ].join("\n")
}

function publicLoopPath(input: {
  sessionId: string
  nodeId: string
}) {
  const { year, month } = beijingYearMonth()
  const directorySegments = [
    "uploads",
    "layer-demo-loops",
    year,
    month,
    input.sessionId,
    input.nodeId,
  ]
  const relativeDir = path.join(...directorySegments)
  const publicRoot = path.join(process.cwd(), "public")
  const outputPath = path.resolve(publicRoot, relativeDir, "loop.mp4")
  if (!outputPath.startsWith(path.resolve(publicRoot) + path.sep)) {
    throw new Error("invalid loop output path")
  }
  return {
    directorySegments,
    outputPath,
    videoUrl: `/${relativeDir.replace(/\\/g, "/")}/loop.mp4`,
  }
}

async function writePublicImageForLoop(input: {
  sessionId: string
  nodeId: string
  imageUrl: string
  role: "start" | "end"
}) {
  const asset = await resolveImageAsset(input.imageUrl)
  const ext = asset.mediaType.includes("jpeg") || asset.mediaType.includes("jpg") ? "jpg" : "png"
  const outputPath = path.join(
    getLayerDemoSessionDir(input.sessionId),
    "loop-inputs",
    input.nodeId,
    `${input.role}.${ext}`,
  )
  await import("node:fs/promises").then(async (fs) => {
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await fs.writeFile(outputPath, asset.buffer)
  })
  return outputPath
}

async function createLocalLoopFallback(input: {
  sessionId: string
  node: LayerDemoNode
  tailImageUrl: string
  outputPath: string
}) {
  const config = readAutoLabelConfig()
  const workDir = path.join(
    getLayerDemoSessionDir(input.sessionId),
    "loop-inputs",
    input.node.id,
  )
  const summaryPath = path.join(workDir, "loop-output.json")
  const startPath = await writePublicImageForLoop({
    sessionId: input.sessionId,
    nodeId: input.node.id,
    imageUrl: input.node.imageUrl,
    role: "start",
  })
  const endPath = await writePublicImageForLoop({
    sessionId: input.sessionId,
    nodeId: input.node.id,
    imageUrl: input.tailImageUrl,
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
      path.relative(process.cwd(), input.outputPath).replace(/\\/g, "/"),
      "--duration-ms",
      "2200",
      "--fps",
      "12",
      "--width",
      String(input.node.imageWidth || 1536),
      "--height",
      String(input.node.imageHeight || 864),
      "--summary",
      path.relative(process.cwd(), summaryPath).replace(/\\/g, "/"),
    ],
    timeoutMs: 120_000,
  })
  if (!result.ok) {
    throw new Error(result.error || "local_loop_video_failed")
  }
  await readFile(summaryPath, "utf8").catch(() => "")
}

export async function generateLayerDemoNodeLoopVideo(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  tailImageUrl?: string
}) {
  const paths = publicLoopPath({
    sessionId: input.sessionId,
    nodeId: input.node.id,
  })
  const motionPlan = input.motionPlan ?? input.node.motionPlan
  const tail =
    input.tailImageUrl
      ? { imageUrl: input.tailImageUrl }
      : await generateLayerDemoLoopTailImage({
          sessionId: input.sessionId,
          node: input.node,
          motionPlan,
        })

  try {
    const video = await generateImageToVideo({
      startImageUrl: input.node.imageUrl,
      endImageUrl: tail.imageUrl,
      prompt: buildLoopVideoPrompt(input.node, motionPlan),
      duration: motionPlan?.loopDurationSec,
      outputPath: paths.outputPath,
      publicUrl: paths.videoUrl,
    })
    const node: LayerDemoNode = {
      ...input.node,
      loopTailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.videoUrl,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_video_queued",
          ),
          "loop_tail_ready",
          `loop_video_${video.provider}_ready`,
        ],
      },
    }
    const session = await addNodeToSession(input.sessionId, node)
    return {
      session,
      node,
      provider: video.provider,
      tailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.videoUrl,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "loop_video_failed"
    await createLocalLoopFallback({
      sessionId: input.sessionId,
      node: input.node,
      tailImageUrl: tail.imageUrl,
      outputPath: paths.outputPath,
    })
    const node: LayerDemoNode = {
      ...input.node,
      loopTailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.videoUrl,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_video_queued",
          ),
          "loop_tail_ready",
          `loop_video_fallback:${message.slice(0, 120)}`,
        ],
      },
    }
    const session = await addNodeToSession(input.sessionId, node)
    return {
      session,
      node,
      provider: "fallback_css" as const,
      tailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.videoUrl,
    }
  }
}

export async function generateLayerDemoLoopTailImage(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
}) {
  const paths = publicLoopPath({
    sessionId: input.sessionId,
    nodeId: input.node.id,
  })
  const tail = await generateOpenFlipbookImage({
    prompt: buildLoopTailPrompt(input.node, input.motionPlan ?? input.node.motionPlan),
    directorySegments: paths.directorySegments,
    fileName: "loop-tail",
  })
  const node: LayerDemoNode = {
    ...input.node,
    loopTailImageUrl: tail.imageUrl,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [
        ...input.node.diagnostics.warnings.filter(
          (warning) =>
            warning !== "loop_tail_queued" && warning !== "loop_tail_ready",
        ),
        "loop_tail_ready",
      ],
    },
  }
  const session = await addNodeToSession(input.sessionId, node)
  return {
    session,
    node,
    imageUrl: tail.imageUrl,
  }
}
