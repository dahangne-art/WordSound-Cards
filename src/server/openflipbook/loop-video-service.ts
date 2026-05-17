import "server-only"

import path from "node:path"
import { readFile } from "node:fs/promises"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { generateImageToVideo } from "@/src/server/integrations/video/image-to-video"
import { generateOpenFlipbookImage } from "@/src/server/openflipbook/image-service"
import {
  openFlipbookNodeAssetPaths,
  openFlipbookNodeDirectorySegments,
} from "@/src/server/openflipbook/asset-paths"
import type { LayerDemoNode } from "@/types/layer-demo"

function buildLoopTailPrompt(node: LayerDemoNode) {
  const visualBrief = node.visualBrief && typeof node.visualBrief === "object"
    ? node.visualBrief as {
        artStyle?: unknown
        palette?: unknown
        motionRules?: unknown
        interactionRules?: unknown
      }
    : null
  const artStyle = typeof visualBrief?.artStyle === "string"
    ? visualBrief.artStyle
    : "the same polished OpenFlipbook visual style as the current page"
  const palette = Array.isArray(visualBrief?.palette)
    ? visualBrief.palette.filter((item): item is string => typeof item === "string")
    : []
  const motionRules = Array.isArray(visualBrief?.motionRules)
    ? visualBrief.motionRules.filter((item): item is string => typeof item === "string")
    : []
  const interactionRules = Array.isArray(visualBrief?.interactionRules)
    ? visualBrief.interactionRules.filter((item): item is string => typeof item === "string")
    : []

  return [
    "Create the loop tail frame for an OpenFlipbook visual-first interactive page.",
    "",
    `Current page topic: ${node.title || node.userPrompt}`,
    `Original page prompt: ${node.imagePrompt}`,
    "",
    "Visual style lock:",
    `- ${artStyle}`,
    ...(palette.length ? [`- Palette: ${palette.join(", ")}`] : []),
    "",
    "Generate the same 16:9 scene with only a subtle natural change:",
    "- tiny lighting shift, slight paper/illustration texture movement, or small object pose variation",
    "- preserve all major object positions and composition",
    "- preserve the current page style, palette, object scale, and visual hierarchy",
    "- do not add UI, cursor, red boxes, labels, or dense text",
    "- keep hotspots spatially valid against the original static image",
    ...motionRules.map((rule) => `- ${rule}`),
    ...interactionRules.map((rule) => `- Preserve interaction rule: ${rule}`),
  ].join("\n")
}

function buildLoopVideoPrompt(node: LayerDemoNode) {
  const visualBrief = node.visualBrief && typeof node.visualBrief === "object"
    ? node.visualBrief as { motionRules?: unknown }
    : null
  const motionRules = Array.isArray(visualBrief?.motionRules)
    ? visualBrief.motionRules.filter((item): item is string => typeof item === "string")
    : []
  return [
    "A seamless short loop for an interactive OpenFlipbook visual page.",
    `Page: ${node.title || node.userPrompt}`,
    "Animate only subtle natural movement between the first frame and the tail frame.",
    "Keep the composition stable so static hover masks remain usable.",
    "No camera shake, no hard cuts, no extra text overlays, no UI elements.",
    ...motionRules,
  ].join("\n")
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
    process.cwd(),
    ".next",
    "openflipbook-loop-inputs",
    input.sessionId,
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
    process.cwd(),
    ".next",
    "openflipbook-loop-inputs",
    input.sessionId,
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
      "1800",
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

export async function generateOpenFlipbookNodeLoopVideo(input: {
  sessionId: string
  node: LayerDemoNode
}) {
  const paths = openFlipbookNodeAssetPaths({
    sessionId: input.sessionId,
    nodeId: input.node.id,
  })
  const tail = await generateOpenFlipbookImage({
    prompt: buildLoopTailPrompt(input.node),
    directorySegments: openFlipbookNodeDirectorySegments({
      sessionId: input.sessionId,
      nodeId: input.node.id,
    }),
    fileName: "loop-tail",
  })

  try {
    const video = await generateImageToVideo({
      startImageUrl: input.node.imageUrl,
      endImageUrl: tail.imageUrl,
      prompt: buildLoopVideoPrompt(input.node),
      outputPath: paths.loopVideoPath,
    })
    return {
      node: {
        ...input.node,
        loopTailImageUrl: tail.imageUrl,
        loopVideoUrl: paths.loopVideoUrl,
        diagnostics: {
          ...input.node.diagnostics,
          warnings: [
            ...input.node.diagnostics.warnings,
            `loop_video_${video.provider}_ready`,
          ],
        },
      },
      provider: video.provider,
      tailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.loopVideoUrl,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "loop_video_failed"
    await createLocalLoopFallback({
      sessionId: input.sessionId,
      node: input.node,
      tailImageUrl: tail.imageUrl,
      outputPath: paths.loopVideoPath,
    })
    return {
      node: {
        ...input.node,
        loopTailImageUrl: tail.imageUrl,
        loopVideoUrl: paths.loopVideoUrl,
        diagnostics: {
          ...input.node.diagnostics,
          warnings: [
            ...input.node.diagnostics.warnings,
            `loop_video_fallback:${message.slice(0, 120)}`,
          ],
        },
      },
      provider: "fallback_css" as const,
      tailImageUrl: tail.imageUrl,
      loopVideoUrl: paths.loopVideoUrl,
    }
  }
}
