import "server-only"

import { mkdir, readFile, stat } from "node:fs/promises"
import path from "node:path"
import * as z from "zod"

import { readAutoLabelConfig } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import { getLayerDemoSessionDir } from "@/src/server/services/layer-demo-session-service"
import { addNodeToSession } from "@/src/server/services/layer-demo-session-service"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoBox,
  LayerDemoLoopQualityReport,
  LayerDemoLoopTrackSet,
  LayerDemoNode,
  LayerDemoNodeMotionPlan,
} from "@/types/layer-demo"

type LoopQualityIssue = LayerDemoLoopQualityReport["issues"][number]
type LoopQualityFrameProbe = NonNullable<
  LayerDemoLoopQualityReport["diagnostics"]
>["frameProbe"]
type LoopQualityVisionJudge = NonNullable<
  NonNullable<LayerDemoLoopQualityReport["diagnostics"]>["visionJudge"]
>
type InternalLoopQualityFrameProbe = NonNullable<LoopQualityFrameProbe> & {
  frames: string[]
}

const DEFAULT_FLX_BASE_URL = "http://flxapi.cc"
const DEFAULT_1024_BASE_URL = "https://1024token.one/v1"
const DEFAULT_VISION_BASE_URL = DEFAULT_FLX_BASE_URL
const DEFAULT_VISION_MODEL = "gpt-5.5"
const DEFAULT_VISION_TIMEOUT_MS = 120_000

const visionJudgeSchema = z.object({
  accepted: z.boolean(),
  score: z.number().finite().min(0).max(1),
  summary: z.string().default(""),
  issues: z
    .array(
      z.object({
        code: z.enum([
          "object_drift",
          "new_text",
          "watermark",
          "deformation",
          "loop_jump",
          "label_mismatch",
          "too_busy",
        ]),
        severity: z.enum(["low", "medium", "high"]),
        message: z.string(),
      }),
    )
    .default([]),
})

function readEnv(...names: string[]) {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return ""
}

function readEnvWithFallback(names: string[], fallback: string) {
  return readEnv(...names) || fallback
}

function readTimeout(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function readBoolean(name: string, fallback: boolean) {
  const value = process.env[name]?.trim().toLowerCase()
  if (!value) return fallback
  if (["1", "true", "yes", "on", "enabled"].includes(value)) return true
  if (["0", "false", "no", "off", "disabled"].includes(value)) return false
  return fallback
}

function buildEndpoint(baseUrl: string, routePath: string) {
  const normalized = baseUrl.replace(/\/+$/, "")
  if (normalized.endsWith("/v1")) return `${normalized}${routePath}`
  return `${normalized}/v1${routePath}`
}

function getFlxVisionJudgeConfig() {
  return {
    enabled: readBoolean("LAYER_DEMO_LOOP_VISION_QUALITY_ENABLED", true),
    baseUrl: readEnvWithFallback(["FLX_IMAGE_BASE_URL"], DEFAULT_VISION_BASE_URL),
    apiKey: readEnv("FLX_IMAGE_API_KEY"),
    model: readEnvWithFallback(
      [
        "LAYER_DEMO_LOOP_VISION_MODEL",
        "LAYER_DEMO_VISION_MODEL",
        "ITHNIK_TEXT_MODEL",
        "NEWAPI_VISION_MODEL",
      ],
      DEFAULT_VISION_MODEL,
    ),
    timeoutMs: readTimeout(
      "LAYER_DEMO_LOOP_VISION_TIMEOUT_MS",
      readTimeout("LAYER_DEMO_VISION_TIMEOUT_MS", DEFAULT_VISION_TIMEOUT_MS),
    ),
  }
}

function getLegacyVisionJudgeConfig() {
  return {
    enabled: readBoolean("LAYER_DEMO_LOOP_VISION_QUALITY_ENABLED", true),
    baseUrl: readEnvWithFallback(
      [
        "LAYER_DEMO_LOOP_VISION_BASE_URL",
        "LAYER_DEMO_VISION_BASE_URL",
        "OPENAI_IMAGE_BASE_URL",
        "GPT_IMAGE_BASE_URL",
        "ITHNIK_TEXT_BASE_URL",
        "ITHNIK_BASE_URL",
        "NEWAPI_BASE_URL",
      ],
      DEFAULT_1024_BASE_URL,
    ),
    apiKey: readEnv(
      "LAYER_DEMO_LOOP_VISION_API_KEY",
      "LAYER_DEMO_VISION_API_KEY",
      "OPENAI_IMAGE_API_KEY",
      "GPT_IMAGE_API_KEY",
      "ITHNIK_TEXT_API_KEY",
      "ITHNIK_API_KEY",
      "NEWAPI_API_KEY",
    ),
    model: readEnvWithFallback(
      [
        "LAYER_DEMO_LOOP_VISION_MODEL",
        "LAYER_DEMO_VISION_MODEL",
        "ITHNIK_TEXT_MODEL",
        "NEWAPI_VISION_MODEL",
      ],
      DEFAULT_VISION_MODEL,
    ),
    timeoutMs: readTimeout(
      "LAYER_DEMO_LOOP_VISION_TIMEOUT_MS",
      readTimeout("LAYER_DEMO_VISION_TIMEOUT_MS", DEFAULT_VISION_TIMEOUT_MS),
    ),
  }
}

type VisionJudgeConfig = ReturnType<typeof getFlxVisionJudgeConfig>

function uniqueVisionJudgeConfigs(configs: VisionJudgeConfig[]) {
  const seen = new Set<string>()
  return configs.filter((config) => {
    const key = `${config.baseUrl}|${config.apiKey}|${config.model}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function visionJudgeConfigs() {
  const configs: VisionJudgeConfig[] = []
  const flx = getFlxVisionJudgeConfig()
  if (readBoolean("FLX_IMAGE_ENABLED", true) && flx.apiKey) {
    configs.push(flx)
  }

  configs.push(getLegacyVisionJudgeConfig())
  return uniqueVisionJudgeConfigs(configs)
}

function extractAssistantText(data: unknown) {
  const choices = (data as { choices?: unknown[] } | null)?.choices
  const first = Array.isArray(choices) ? choices[0] : null
  const message =
    first && typeof first === "object"
      ? (first as { message?: { content?: unknown } }).message
      : null
  const content = message?.content
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (!item || typeof item !== "object") return ""
        const record = item as { text?: unknown }
        return typeof record.text === "string" ? record.text : ""
      })
      .filter(Boolean)
      .join("\n")
  }
  return ""
}

function extractJsonObject(text: string) {
  const withoutFence = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()
  if (!withoutFence) return null
  try {
    return JSON.parse(withoutFence) as unknown
  } catch {
    const start = withoutFence.indexOf("{")
    const end = withoutFence.lastIndexOf("}")
    if (start < 0 || end <= start) return null
    try {
      return JSON.parse(withoutFence.slice(start, end + 1)) as unknown
    } catch {
      return null
    }
  }
}

function isTimeoutError(error: unknown) {
  return (
    error instanceof DOMException && error.name === "TimeoutError"
  ) || (error instanceof Error && error.name === "TimeoutError")
}

function publicUrlToLocalPath(url: string | undefined) {
  if (!url?.startsWith("/")) return null
  const clean = url.split("?")[0]?.split("#")[0]
  if (!clean) return null
  return path.join(process.cwd(), "public", ...clean.replace(/^\/+/, "").split("/"))
}

function boxDrift(a: LayerDemoBox, b: LayerDemoBox) {
  return Math.max(
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    Math.abs(a.w - b.w),
    Math.abs(a.h - b.h),
  )
}

function boxInBounds(box: LayerDemoBox) {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.w) &&
    Number.isFinite(box.h) &&
    box.x >= 0 &&
    box.y >= 0 &&
    box.w > 0 &&
    box.h > 0 &&
    box.x + box.w <= 1.0001 &&
    box.y + box.h <= 1.0001
  )
}

function motionDriftLimit(input: {
  hotspotId: string
  motionPlan?: LayerDemoNodeMotionPlan
}) {
  return (
    input.motionPlan?.objectMotions.find(
      (motion) => motion.hotspotId === input.hotspotId,
    )?.bboxDriftLimit ?? 0.05
  )
}

async function probeVideoFrames(input: {
  sessionId: string
  node: LayerDemoNode
  localPath: string
}): Promise<InternalLoopQualityFrameProbe> {
  const config = readAutoLabelConfig()
  const workDir = path.join(
    getLayerDemoSessionDir(input.sessionId),
    "loop-quality-work",
    input.node.id.replace(/[^a-zA-Z0-9_-]/g, "_"),
  )
  const framesDir = path.join(workDir, "frames")
  const outputPath = path.join(workDir, "extract-output.json")
  await mkdir(workDir, { recursive: true })
  const extract = await runPythonWorker({
    pythonPath: config.pythonPath,
    args: [
      "scripts/autolabel/video_frame_extract.py",
      "--video",
      path.relative(process.cwd(), input.localPath).replace(/\\/g, "/"),
      "--output-dir",
      path.relative(process.cwd(), framesDir).replace(/\\/g, "/"),
      "--fps",
      "2",
      "--target-width",
      "480",
      "--output",
      path.relative(process.cwd(), outputPath).replace(/\\/g, "/"),
    ],
    timeoutMs: 90_000,
  })
  if (!extract.ok) {
    return {
      ok: false,
      frames: [],
      warnings: [`quality_frame_extract_failed:${extract.error ?? "unknown"}`],
    }
  }
  const output = JSON.parse(await readFile(outputPath, "utf8")) as {
    ok?: boolean
    frames?: string[]
    frameCount?: number
    width?: number
    height?: number
    warnings?: string[]
  }
  return {
    ok: output.ok !== false && Number(output.frameCount ?? 0) > 0,
    frames: output.frames?.map((frame) => path.join(framesDir, frame)) ?? [],
    frameCount: output.frameCount,
    width: output.width,
    height: output.height,
    warnings: output.warnings ?? [],
  }
}

function publicFrameProbe(
  frameProbe: InternalLoopQualityFrameProbe | undefined,
): LoopQualityFrameProbe | undefined {
  if (!frameProbe) return undefined
  const { frames: _frames, ...safeFrameProbe } = frameProbe
  return safeFrameProbe
}

async function frameDataUrls(framePaths: string[]) {
  const selected = framePaths.length <= 4
    ? framePaths
    : [
        framePaths[0],
        framePaths[Math.floor(framePaths.length / 3)],
        framePaths[Math.floor((framePaths.length * 2) / 3)],
        framePaths[framePaths.length - 1],
      ].filter((value): value is string => Boolean(value))
  const unique = Array.from(new Set(selected)).slice(0, 4)
  return Promise.all(
    unique.map(async (framePath) => {
      const buffer = await readFile(framePath)
      return `data:image/jpeg;base64,${buffer.toString("base64")}`
    }),
  )
}

function buildVisionJudgePrompt(input: {
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
}) {
  const labels = input.node.hotspots
    .filter((hotspot) => hotspot.confidence >= 0.25)
    .map((hotspot) => `${hotspot.label} (${hotspot.zhLabel})`)
    .slice(0, 12)
    .join(", ")
  const motions = input.motionPlan?.objectMotions
    .map((motion) => `${motion.label}: ${motion.motion}, drift<=${motion.bboxDriftLimit}`)
    .join("\n") || "subtle object-level motion only"
  const trackSummary =
    input.loopTrackSet?.objects
      .map(
        (object) =>
          `${object.label}: ${object.trackingPrecision}, ${object.frames.length} frames`,
      )
      .join("\n") || "missing"
  return [
    "You are a strict visual QA judge for a children's interactive English learning page loop video.",
    "Judge only whether the loop is safe to show as the live learning page.",
    "",
    `Page topic: ${input.node.title || input.node.userPrompt}`,
    `Learnable objects: ${labels || "none"}`,
    "",
    "Allowed motion plan:",
    motions,
    "",
    "Tracking summary:",
    trackSummary,
    "",
    "Reject if any issue harms user perception or learning interaction:",
    "- new visible text, captions, arrows, red boxes, UI chrome, or watermark",
    "- obvious object deformation, identity changes, or new unrelated objects",
    "- camera zoom, shake, crop, or large scene movement",
    "- large jump between first and last frame",
    "- objects drift so labels/clicks would feel detached",
    "- background motion is too busy for children learning words",
    "",
    "Return JSON only:",
    '{ "accepted": true, "score": 0.0, "summary": "short reason", "issues": [ { "code": "new_text", "severity": "high", "message": "..." } ] }',
  ].join("\n")
}

async function judgeWithVision(input: {
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
  frameProbe?: InternalLoopQualityFrameProbe
}): Promise<{
  issues: LoopQualityIssue[]
  visionJudge: LoopQualityVisionJudge
}> {
  const configs = visionJudgeConfigs()
  const primaryConfig = configs[0] ?? getLegacyVisionJudgeConfig()
  const warnings: string[] = []
  if (!primaryConfig.enabled) {
    return {
      issues: [],
      visionJudge: {
        attempted: false,
        model: primaryConfig.model,
        warnings: ["vision_judge_disabled"],
      },
    }
  }
  if (!configs.some((config) => config.apiKey)) {
    return {
      issues: [
        {
          code: "deformation",
          severity: "high",
          message: "loop vision quality judge is not configured",
        },
      ],
      visionJudge: {
        attempted: false,
        model: primaryConfig.model,
        warnings: ["vision_judge_missing_api_key"],
      },
    }
  }
  const frames = input.frameProbe?.frames ?? []
  if (!frames.length) {
    return {
      issues: [
        {
          code: "deformation",
          severity: "high",
          message: "loop vision quality judge has no frames to inspect",
        },
      ],
      visionJudge: {
        attempted: false,
        model: primaryConfig.model,
        warnings: ["vision_judge_missing_frames"],
      },
    }
  }

  let imageUrls: string[]
  try {
    imageUrls = await frameDataUrls(frames)
  } catch (error) {
    return {
      issues: [
        {
          code: "deformation",
          severity: "high",
          message: "loop vision quality frames could not be read",
        },
      ],
      visionJudge: {
        attempted: false,
        model: primaryConfig.model,
        warnings: [
          `vision_judge_frame_read_failed:${error instanceof Error ? error.message : "unknown"}`,
        ],
      },
    }
  }

  let lastWarning = "vision_judge_request_failed"
  let lastModel = primaryConfig.model
  for (const config of configs) {
    if (!config.apiKey) continue
    lastModel = config.model

    let response: Response
    try {
      response = await fetch(buildEndpoint(config.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: buildVisionJudgePrompt(input),
                },
                ...imageUrls.map((url) => ({
                  type: "image_url",
                  image_url: { url },
                })),
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      })
    } catch (error) {
      lastWarning = `${isTimeoutError(error) ? "vision_judge_timeout" : "vision_judge_request_failed"}:${error instanceof Error ? error.message : "unknown"}`
      warnings.push(lastWarning)
      console.warn("[layer-demo] loop vision judge failed, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
        error: lastWarning,
      })
      continue
    }

    const data = response.headers
      .get("content-type")
      ?.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "")
    if (!response.ok) {
      lastWarning = `vision_judge_http_${response.status}`
      warnings.push(lastWarning)
      console.warn("[layer-demo] loop vision judge HTTP error, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
        status: response.status,
      })
      continue
    }
    const text = extractAssistantText(data)
    const json = extractJsonObject(text)
    const parsed = visionJudgeSchema.safeParse(json)
    if (!parsed.success) {
      lastWarning = "vision_judge_schema_mismatch"
      warnings.push(lastWarning)
      console.warn("[layer-demo] loop vision judge schema mismatch, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
      })
      continue
    }
    if (!parsed.data.accepted) {
      warnings.push("vision_judge_rejected")
    }
    const issues = parsed.data.issues.map((issue) => ({
      code: issue.code,
      severity: issue.severity,
      message: issue.message.slice(0, 220),
    }))
    return {
      issues,
      visionJudge: {
        attempted: true,
        model: config.model,
        accepted: parsed.data.accepted,
        score: parsed.data.score,
        summary: parsed.data.summary.slice(0, 240),
        warnings,
      },
    }
  }

  return {
    issues: [
      {
        code: "deformation",
        severity: "high",
        message: "loop vision quality judge failed across all configured gateways",
      },
    ],
    visionJudge: {
      attempted: true,
      model: lastModel,
      warnings: warnings.length ? warnings : [lastWarning],
    },
  }
}

async function videoIssues(input: {
  sessionId: string
  node: LayerDemoNode
}) {
  const issues: LoopQualityIssue[] = []
  let frameProbe: InternalLoopQualityFrameProbe | undefined
  const localPath = publicUrlToLocalPath(input.node.loopVideoUrl)
  if (!input.node.loopVideoUrl || !localPath) {
    issues.push({
      code: "video_missing",
      severity: "high",
      message: "loop video url is missing or not local",
    })
    return { issues, frameProbe }
  }
  try {
    const fileStat = await stat(localPath)
    if (fileStat.size < 2048) {
      issues.push({
        code: "video_unreadable",
        severity: "high",
        message: "loop video file is too small to trust",
      })
    }
    frameProbe = await probeVideoFrames({
      sessionId: input.sessionId,
      node: input.node,
      localPath,
    })
    if (!frameProbe.ok) {
      issues.push({
        code: "video_unreadable",
        severity: "high",
        message: "loop video could not be decoded into frames",
      })
    }
  } catch {
    issues.push({
      code: "video_missing",
      severity: "high",
      message: "loop video file does not exist",
    })
  }
  return { issues, frameProbe }
}

function trackIssues(input: {
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
}) {
  const issues: LoopQualityIssue[] = []
  const trackSet = input.loopTrackSet
  if (!trackSet) {
    issues.push({
      code: "track_missing",
      severity: "high",
      message: "loopTrackSet is missing",
    })
    return issues
  }
  const trackedIds = new Set(trackSet.objects.map((object) => object.hotspotId))
  for (const hotspot of input.node.hotspots.filter((item) => item.confidence >= 0.25)) {
    if (!trackedIds.has(hotspot.id)) {
      issues.push({
        code: "track_missing",
        severity: "high",
        message: `${hotspot.label} is missing from loopTrackSet`,
      })
    }
  }
  for (const object of trackSet.objects) {
    if (!object.frames.length) {
      issues.push({
        code: "track_missing",
        severity: "high",
        message: `${object.label} has no tracking frames`,
      })
      continue
    }
    if (object.trackingPrecision === "low") {
      const trackingRequired =
        input.motionPlan?.objectMotions.find(
          (motion) => motion.hotspotId === object.hotspotId,
        )?.trackingRequired !== false
      issues.push({
        code: "track_low_confidence",
        severity: trackingRequired ? "high" : "medium",
        message: `${object.label} uses low precision tracking`,
      })
    }
    const firstFrame = object.frames[0]
    const lastFrame = object.frames[object.frames.length - 1]
    const limit = motionDriftLimit({
      hotspotId: object.hotspotId,
      motionPlan: input.motionPlan,
    })
    if (firstFrame && lastFrame && boxDrift(firstFrame.bbox, lastFrame.bbox) > limit * 1.4) {
      issues.push({
        code: "loop_jump",
        severity: "high",
        message: `${object.label} first and last tracking boxes do not reconnect cleanly`,
      })
    }
    for (const frame of object.frames) {
      if (!boxInBounds(frame.bbox)) {
        issues.push({
          code: "object_drift",
          severity: "high",
          message: `${object.label} tracking box is out of bounds`,
        })
        break
      }
      if (firstFrame && boxDrift(firstFrame.bbox, frame.bbox) > limit * 2.5) {
        issues.push({
          code: "object_drift",
          severity: "high",
          message: `${object.label} drift exceeds motion plan limit`,
        })
        break
      }
    }
  }
  return issues
}

function scoreForIssues(issues: LoopQualityIssue[]) {
  let score = 1
  for (const issue of issues) {
    score -= issue.severity === "high" ? 0.34 : issue.severity === "medium" ? 0.16 : 0.06
  }
  return Math.max(0, Math.min(1, Number(score.toFixed(2))))
}

function fallbackForIssues(
  issues: LoopQualityIssue[],
): LayerDemoLoopQualityReport["fallback"] {
  if (!issues.length) return "none"
  if (issues.some((issue) => issue.code === "track_missing" || issue.code === "track_low_confidence")) {
    return "retry_track"
  }
  if (issues.some((issue) => issue.code === "object_drift" || issue.code === "loop_jump")) {
    return "retry_video"
  }
  if (issues.some((issue) => issue.code === "video_missing" || issue.code === "video_unreadable")) {
    return "retry_video"
  }
  return "safe_base_image"
}

export async function judgeLayerDemoLoopQuality(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
}): Promise<{
  session: Awaited<ReturnType<typeof addNodeToSession>>
  node: LayerDemoNode
  loopQuality: LayerDemoLoopQualityReport
}> {
  const videoCheck = await videoIssues({
    sessionId: input.sessionId,
    node: input.node,
  })
  const visionCheck = await judgeWithVision({
    node: input.node,
    motionPlan: input.motionPlan ?? input.node.motionPlan,
    loopTrackSet: input.loopTrackSet ?? input.node.loopTrackSet,
    frameProbe: videoCheck.frameProbe,
  })
  const usedLocalFallback = input.node.diagnostics.warnings.some((warning) =>
    warning.startsWith("loop_video_fallback:"),
  )
  const issues = [
    ...videoCheck.issues,
    ...(usedLocalFallback
      ? [
          {
            code: "deformation" as const,
            severity: "high" as const,
            message: "local fallback loop is only a protection asset and cannot be shown as final page motion",
          },
        ]
      : []),
    ...trackIssues({
      node: input.node,
      motionPlan: input.motionPlan ?? input.node.motionPlan,
      loopTrackSet: input.loopTrackSet ?? input.node.loopTrackSet,
    }),
    ...visionCheck.issues,
  ]
  const score = scoreForIssues(issues)
  const accepted =
    score >= 0.72 &&
    visionCheck.visionJudge.accepted !== false &&
    !issues.some((issue) => issue.severity === "high")
  const loopQuality: LayerDemoLoopQualityReport = {
    accepted,
    score,
    checkedAt: nowIso(),
    provider: visionCheck.visionJudge.attempted ? "vision_judge" : "heuristic",
    issues,
    fallback: fallbackForIssues(issues),
    diagnostics: {
      frameProbe: publicFrameProbe(videoCheck.frameProbe),
      visionJudge: visionCheck.visionJudge,
    },
  }
  const node: LayerDemoNode = {
    ...input.node,
    loopQuality,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [
        ...input.node.diagnostics.warnings.filter(
          (warning) =>
            warning !== "loop_quality_queued" &&
            warning !== "loop_quality_ready" &&
            warning !== "loop_quality_rejected",
        ),
        accepted ? "loop_quality_ready" : "loop_quality_rejected",
      ],
    },
  }
  const session = await addNodeToSession(input.sessionId, node)
  return {
    session,
    node,
    loopQuality,
  }
}
