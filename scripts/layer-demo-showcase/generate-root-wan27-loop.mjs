import { readFileSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import qiniu from "qiniu"

const ROOT = process.cwd()
const MOTION_DIR = path.join(
  ROOT,
  "public",
  "layer-demo-showcase",
  "security-tray",
  "motion",
)
const ROOT_IMAGE_PATH = path.join(MOTION_DIR, "root.png")
const OUTPUT_PATH = path.join(MOTION_DIR, "root-wan27-loop.mp4")
const SUMMARY_PATH = path.join(MOTION_DIR, "root-wan27-loop-summary.json")

function readLocalEnv() {
  try {
    return readFileSync(path.join(ROOT, ".env.local"), "utf8")
  } catch {
    return ""
  }
}

function parseEnvValue(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function loadEnv() {
  for (const line of readLocalEnv().split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = parseEnvValue(match[2])
    }
  }
}

function readEnv(name, fallback = "") {
  return process.env[name]?.trim() || fallback
}

function endpoint(name, fallback) {
  return readEnv(name, fallback).replace(/\/+$/, "")
}

function apiKey() {
  return readEnv("WAN_API_KEY", readEnv("DASHSCOPE_API_KEY"))
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}

function extractTaskId(data) {
  return firstString(
    data?.output?.task_id,
    data?.output?.taskId,
    data?.task_id,
    data?.taskId,
    data?.id,
    data?.data?.task_id,
    data?.data?.taskId,
    data?.data?.id,
  )
}

function extractTaskStatus(data) {
  return firstString(
    data?.output?.task_status,
    data?.output?.status,
    data?.task_status,
    data?.status,
    data?.data?.task_status,
    data?.data?.status,
  ).toLowerCase()
}

function extractVideoUrl(data) {
  const results =
    (Array.isArray(data?.output?.results) && data.output.results) ||
    (Array.isArray(data?.data?.results) && data.data.results) ||
    (Array.isArray(data?.results) && data.results) ||
    []
  const firstResult = results[0] || {}
  const videos =
    (Array.isArray(data?.output?.videos) && data.output.videos) ||
    (Array.isArray(data?.data?.videos) && data.data.videos) ||
    (Array.isArray(data?.videos) && data.videos) ||
    []
  const firstVideo = videos[0] || {}
  return firstString(
    data?.output?.video_url,
    data?.output?.videoUrl,
    data?.output?.url,
    data?.video_url,
    data?.videoUrl,
    data?.url,
    data?.data?.video_url,
    data?.data?.videoUrl,
    data?.data?.url,
    firstResult.url,
    firstResult.video_url,
    firstResult.videoUrl,
    firstVideo.url,
    firstVideo.video_url,
    firstVideo.videoUrl,
  )
}

async function readJsonOrText(response) {
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return response.json().catch(() => null)
  }
  return response.text().catch(() => "")
}

function sanitize(value) {
  try {
    return JSON.stringify(value)
      .replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]")
      .slice(0, 600)
  } catch {
    return String(value).slice(0, 600)
  }
}

async function writeJson(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify(data, null, 2), "utf8")
}

function buildPrompt() {
  return [
    "Create a premium 15-second seamless loop for this interactive illustrated airport security learning page.",
    "Use the provided image as both the exact first frame and exact final frame. Start and end with the same layout.",
    "Locked camera, no zoom, no pan, no crop, no scene change.",
    "Keep the same 16:9 composition, educational illustration style, object identities, and readable text.",
    "The scene must visibly feel alive. Use clear but controlled motion that users can notice in the demo.",
    "Animate the scanner conveyor belt continuously rolling from right to left with moving belt ridges and soft shadows.",
    "Make the red, yellow, and green scanner lights blink in a refined sequence, with a faint scanning glow around the machine entrance.",
    "Let the black rubber curtain strips sway slightly as if air is moving through the scanner.",
    "Outside the window, make the airplane slowly taxi or drift across the view, and move the clouds more visibly over the 15 seconds.",
    "Add gentle sunlight and reflection movement across the window glass, floor, tray, water bottle, laptop screen, suitcase shell, passport, and boarding pass.",
    "Let small paper edges on the boarding pass and passport lift or flutter subtly, then settle back.",
    "Let the empty tray slide only a few pixels and return, and let the suitcase wheels rotate or bob very slightly, while the main object positions remain anchored for UI hotspots.",
    "The laptop screen may show a soft glow sweep, and the water bottle may shimmer with tiny liquid/refraction highlights.",
    "All key clickable objects must remain in their original locations by the final frame: suitcase, laptop, shoes, bottle, passport, boarding pass, tray, sign, and scanner.",
    "No new objects, no added people, no extra labels, no subtitles, no watermark, no object deformation, no unreadable text changes, no flicker, no camera shake.",
    "Make the final second ease every moving object back to the original still image so the loop restarts cleanly.",
  ].join("\n")
}

function config() {
  return {
    submitUrl: endpoint(
      "WAN27_SUBMIT_URL",
      endpoint(
        "WAN_SUBMIT_URL",
        "https://dashscope.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis",
      ),
    ),
    taskUrl: endpoint(
      "WAN27_TASK_URL",
      endpoint("WAN_TASK_URL", "https://dashscope.aliyuncs.com/api/v1/tasks"),
    ),
    model: readEnv("WAN27_VIDEO_MODEL", "wan2.7-i2v"),
    resolution: readEnv("WAN27_VIDEO_RESOLUTION", "1080P"),
    duration: Number.parseInt(readEnv("WAN27_VIDEO_DURATION", "15"), 10),
    pollIntervalMs: Number.parseInt(readEnv("WAN27_POLL_INTERVAL_MS", "8000"), 10),
    timeoutMs: Number.parseInt(readEnv("WAN27_VIDEO_TIMEOUT_MS", "1200000"), 10),
  }
}

function qiniuConfigured() {
  return Boolean(
    readEnv("STORAGE_BUCKET") &&
      readEnv("STORAGE_ACCESS_KEY_ID") &&
      readEnv("STORAGE_SECRET_ACCESS_KEY") &&
      readEnv("STORAGE_PUBLIC_BASE_URL"),
  )
}

function qiniuZone(region) {
  const normalized = region.trim().toLowerCase()
  if (!normalized || normalized === "auto") return null
  if (normalized === "z0" || normalized === "cn-east-1") return qiniu.zone.Zone_z0
  if (normalized === "cn-east-2" || normalized === "east-2") {
    return qiniu.zone.Zone_cn_east_2
  }
  if (normalized === "z1" || normalized === "cn-north-1") return qiniu.zone.Zone_z1
  if (normalized === "z2" || normalized === "cn-south-1") return qiniu.zone.Zone_z2
  if (normalized === "na0" || normalized === "us-north-1") return qiniu.zone.Zone_na0
  if (normalized === "as0" || normalized === "ap-southeast-1") return qiniu.zone.Zone_as0
  throw new Error(`unsupported_qiniu_region:${region}`)
}

function encodeObjectKey(key) {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

function qiniuPublicUrl(key) {
  const baseUrl = readEnv("STORAGE_PUBLIC_BASE_URL").replace(/\/+$/, "")
  return `${baseUrl}/${encodeObjectKey(key)}`
}

async function uploadFrameToQiniu(buffer) {
  if (!qiniuConfigured()) {
    throw new Error(
      "missing_public_frame_url: set WAN27_FRAME_URL or configure Qiniu STORAGE_* env values",
    )
  }

  const objectKey = "uploads/layer-demo-showcase/security-tray/root-wan27-frame.png"
  const mac = new qiniu.auth.digest.Mac(
    readEnv("STORAGE_ACCESS_KEY_ID"),
    readEnv("STORAGE_SECRET_ACCESS_KEY"),
  )
  const putPolicy = new qiniu.rs.PutPolicy({
    scope: `${readEnv("STORAGE_BUCKET")}:${objectKey}`,
  })
  const uploadToken = putPolicy.uploadToken(mac)
  const zone = qiniuZone(readEnv("STORAGE_REGION", "auto"))
  const uploadConfig = new qiniu.conf.Config({
    useHttpsDomain: true,
    ...(zone ? { zone } : {}),
  })
  const uploader = new qiniu.form_up.FormUploader(uploadConfig)
  const putExtra = new qiniu.form_up.PutExtra()
  putExtra.mimeType = "image/png"

  const result = await uploader.put(uploadToken, objectKey, buffer, putExtra)
  if (!result.ok()) {
    const message =
      result.data?.error ||
      result.data?.error_code ||
      `status=${result.resp.statusCode}`
    throw new Error(`qiniu_upload_failed:${message}`)
  }
  return qiniuPublicUrl(objectKey)
}

async function resolveFrameUrl(buffer) {
  const configuredUrl = readEnv("WAN27_FRAME_URL")
  if (configuredUrl) return configuredUrl
  return uploadFrameToQiniu(buffer)
}

async function submitTask({ key, prompt, mediaUrl, cfg }) {
  const payload = {
    model: cfg.model,
    input: {
      prompt,
      media: [
        {
          type: "first_frame",
          url: mediaUrl,
        },
        {
          type: "last_frame",
          url: mediaUrl,
        },
      ],
    },
    parameters: {
      resolution: cfg.resolution,
      duration: cfg.duration,
      prompt_extend: false,
      watermark: false,
    },
  }

  const response = await fetch(cfg.submitUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-DashScope-Async": "enable",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(120_000),
  })
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new Error(`wan27_submit_http_${response.status}:${sanitize(data)}`)
  }
  const taskId = extractTaskId(data)
  if (!taskId) {
    throw new Error(`wan27_submit_missing_task:${sanitize(data)}`)
  }
  return { taskId, rawStatus: extractTaskStatus(data), payload }
}

async function getTask({ key, cfg, taskId }) {
  const response = await fetch(`${cfg.taskUrl}/${encodeURIComponent(taskId)}`, {
    headers: {
      Authorization: `Bearer ${key}`,
    },
    signal: AbortSignal.timeout(60_000),
  })
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new Error(`wan27_task_http_${response.status}:${sanitize(data)}`)
  }
  return {
    status: extractTaskStatus(data),
    videoUrl: extractVideoUrl(data),
    raw: data,
  }
}

async function waitForTask({ key, cfg, taskId }) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < cfg.timeoutMs) {
    const task = await getTask({ key, cfg, taskId })
    if (
      task.videoUrl &&
      ["succeeded", "success", "completed", "succeed"].includes(task.status)
    ) {
      return task
    }
    if (task.videoUrl && !task.status) return task
    if (["failed", "fail", "error", "canceled", "cancelled"].includes(task.status)) {
      throw new Error(`wan27_task_failed:${task.status}:${sanitize(task.raw)}`)
    }
    await new Promise((resolve) => setTimeout(resolve, cfg.pollIntervalMs))
  }
  throw new Error("wan27_task_timeout")
}

async function downloadVideo(videoUrl, outputPath) {
  const response = await fetch(videoUrl, {
    signal: AbortSignal.timeout(240_000),
  })
  if (!response.ok) {
    throw new Error(`wan27_download_http_${response.status}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, buffer)
  return buffer.byteLength
}

loadEnv()

const cfg = config()
const key = apiKey()
const prompt = buildPrompt()
const startedAt = new Date().toISOString()

if (!key) {
  await writeJson(SUMMARY_PATH, {
    status: "blocked",
    provider: "wan",
    model: cfg.model,
    reason: "missing WAN_API_KEY or DASHSCOPE_API_KEY",
    firstFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    lastFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    remoteFrameUrl: readEnv("WAN27_FRAME_URL") || undefined,
    output: "/layer-demo-showcase/security-tray/motion/root-wan27-loop.mp4",
    duration: cfg.duration,
    resolution: cfg.resolution,
    prompt,
    updatedAt: startedAt,
  })
  console.error("missing WAN_API_KEY or DASHSCOPE_API_KEY")
  process.exitCode = 1
} else {
  await mkdir(MOTION_DIR, { recursive: true })
  const imageBuffer = await readFile(ROOT_IMAGE_PATH)
  const mediaUrl = await resolveFrameUrl(imageBuffer)
  const submitted = await submitTask({ key, prompt, mediaUrl, cfg })
  await writeJson(SUMMARY_PATH, {
    status: "submitted",
    provider: "wan",
    model: cfg.model,
    taskId: submitted.taskId,
    firstFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    lastFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    remoteFrameUrl: mediaUrl,
    output: "/layer-demo-showcase/security-tray/motion/root-wan27-loop.mp4",
    duration: cfg.duration,
    resolution: cfg.resolution,
    prompt,
    startedAt,
    updatedAt: new Date().toISOString(),
  })
  console.log(`submitted ${submitted.taskId}`)

  const task = await waitForTask({ key, cfg, taskId: submitted.taskId })
  const bytes = await downloadVideo(task.videoUrl, OUTPUT_PATH)
  await writeJson(SUMMARY_PATH, {
    status: "ready",
    provider: "wan",
    model: cfg.model,
    taskId: submitted.taskId,
    remoteVideoUrl: task.videoUrl,
    videoUrl: "/layer-demo-showcase/security-tray/motion/root-wan27-loop.mp4",
    firstFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    lastFrame: "/layer-demo-showcase/security-tray/motion/root.png",
    duration: cfg.duration,
    resolution: cfg.resolution,
    bytes,
    prompt,
    startedAt,
    updatedAt: new Date().toISOString(),
  })
  console.log(`saved ${OUTPUT_PATH} (${bytes} bytes)`)
}
