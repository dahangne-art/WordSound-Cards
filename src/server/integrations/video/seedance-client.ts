import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"

export class SeedanceConfigError extends Error {
  exposeMessage: string

  constructor(message: string, exposeMessage = "Seedance 视频 API 未配置") {
    super(message)
    this.name = "SeedanceConfigError"
    this.exposeMessage = exposeMessage
  }
}

export class SeedanceClientError extends Error {
  exposeMessage: string

  constructor(message: string, exposeMessage = "Seedance 视频生成失败") {
    super(message)
    this.name = "SeedanceClientError"
    this.exposeMessage = exposeMessage
  }
}

export type SeedanceImageToVideoInput = {
  startImageUrl: string
  endImageUrl: string
  prompt: string
  duration?: number
}

function readEnv(name: string, fallback = "") {
  const value = process.env[name]?.trim()
  return value || fallback
}

function readPositiveInteger(name: string, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

function normalizeEndpoint(value: string) {
  return value.replace(/\/+$/, "")
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}

function sanitizeUpstreamError(value: unknown) {
  if (!value) return ""
  try {
    return JSON.stringify(value)
      .replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]")
      .slice(0, 300)
  } catch {
    return String(value).slice(0, 300)
  }
}

async function readJsonOrText(response: Response) {
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return response.json().catch(() => null)
  }
  return response.text().catch(() => "")
}

async function toDataUrl(value: string) {
  if (/^https?:\/\//i.test(value)) return value
  if (/^data:/i.test(value)) return value
  const asset = await resolveImageAsset(value)
  return `data:${asset.mediaType};base64,${asset.buffer.toString("base64")}`
}

function extractTaskId(data: unknown) {
  const record = data as Record<string, unknown>
  const output = record?.output as Record<string, unknown> | undefined
  const dataRecord = record?.data as Record<string, unknown> | undefined
  return firstString(
    output?.task_id,
    output?.taskId,
    record?.task_id,
    record?.taskId,
    record?.id,
    dataRecord?.task_id,
    dataRecord?.taskId,
    dataRecord?.id,
  )
}

function extractTaskStatus(data: unknown) {
  const record = data as Record<string, unknown>
  const output = record?.output as Record<string, unknown> | undefined
  const dataRecord = record?.data as Record<string, unknown> | undefined
  return firstString(
    output?.task_status,
    output?.status,
    record?.task_status,
    record?.status,
    dataRecord?.task_status,
    dataRecord?.status,
  ).toLowerCase()
}

function extractVideoUrl(data: unknown) {
  const record = data as Record<string, unknown>
  const output = record?.output as Record<string, unknown> | undefined
  const dataRecord = record?.data as Record<string, unknown> | undefined
  const videos =
    (Array.isArray(output?.videos) ? output.videos : undefined) ??
    (Array.isArray(dataRecord?.videos) ? dataRecord.videos : undefined) ??
    (Array.isArray(record?.videos) ? record.videos : undefined)
  const firstVideo = videos?.[0] as Record<string, unknown> | undefined
  return firstString(
    output?.video_url,
    output?.videoUrl,
    output?.url,
    record?.video_url,
    record?.videoUrl,
    record?.url,
    dataRecord?.video_url,
    dataRecord?.videoUrl,
    dataRecord?.url,
    firstVideo?.url,
    firstVideo?.video_url,
    firstVideo?.videoUrl,
  )
}

export function readSeedanceConfig() {
  return {
    apiKey: readEnv("SEEDANCE_API_KEY"),
    submitUrl: normalizeEndpoint(readEnv("SEEDANCE_SUBMIT_URL")),
    taskUrl: normalizeEndpoint(readEnv("SEEDANCE_TASK_URL")),
    model: readEnv("SEEDANCE_VIDEO_MODEL", "seedance-i2v"),
    size: readEnv("SEEDANCE_VIDEO_SIZE", "1280*720"),
    duration: readPositiveInteger("SEEDANCE_VIDEO_DURATION", 5, 1, 10),
    timeoutMs: readPositiveInteger("SEEDANCE_VIDEO_TIMEOUT_MS", 900_000, 60_000, 1_800_000),
    pollIntervalMs: readPositiveInteger("SEEDANCE_POLL_INTERVAL_MS", 5000, 1000, 60_000),
  }
}

export function assertSeedanceConfig() {
  const config = readSeedanceConfig()
  if (!config.apiKey) throw new SeedanceConfigError("missing_seedance_api_key")
  if (!config.submitUrl) throw new SeedanceConfigError("missing_seedance_submit_url")
  if (!config.taskUrl) throw new SeedanceConfigError("missing_seedance_task_url")
  return config
}

function seedanceHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  }
}

export async function submitSeedanceImageToVideo(input: SeedanceImageToVideoInput) {
  const config = assertSeedanceConfig()
  const [firstFrameUrl, lastFrameUrl] = await Promise.all([
    toDataUrl(input.startImageUrl),
    toDataUrl(input.endImageUrl),
  ])
  const response = await fetch(config.submitUrl, {
    method: "POST",
    headers: seedanceHeaders(config.apiKey),
    body: JSON.stringify({
      model: config.model,
      input: {
        prompt: input.prompt,
        first_frame_url: firstFrameUrl,
        last_frame_url: lastFrameUrl,
        image_url: firstFrameUrl,
        end_frame_url: lastFrameUrl,
      },
      parameters: {
        size: config.size,
        duration: input.duration ?? config.duration,
      },
    }),
    signal: AbortSignal.timeout(Math.min(config.timeoutMs, 120_000)),
  })
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new SeedanceClientError(
      `seedance_submit_http_${response.status}:${sanitizeUpstreamError(data)}`,
    )
  }
  const taskId = extractTaskId(data)
  if (!taskId) {
    throw new SeedanceClientError(`seedance_submit_missing_task:${sanitizeUpstreamError(data)}`)
  }
  return {
    taskId,
    rawStatus: extractTaskStatus(data),
  }
}

export async function getSeedanceVideoTask(taskId: string) {
  const config = assertSeedanceConfig()
  const response = await fetch(`${config.taskUrl}/${encodeURIComponent(taskId)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
    },
    signal: AbortSignal.timeout(60_000),
  })
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new SeedanceClientError(
      `seedance_task_http_${response.status}:${sanitizeUpstreamError(data)}`,
    )
  }
  return {
    status: extractTaskStatus(data),
    videoUrl: extractVideoUrl(data),
  }
}

export async function waitForSeedanceVideo(taskId: string, options?: {
  timeoutMs?: number
  pollIntervalMs?: number
}) {
  const config = readSeedanceConfig()
  const timeoutMs = options?.timeoutMs ?? config.timeoutMs
  const pollIntervalMs = options?.pollIntervalMs ?? config.pollIntervalMs
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const task = await getSeedanceVideoTask(taskId)
    if (
      task.videoUrl &&
      ["succeeded", "success", "completed", "succeed"].includes(task.status)
    ) {
      return task
    }
    if (task.videoUrl && !task.status) return task
    if (["failed", "fail", "error", "canceled", "cancelled"].includes(task.status)) {
      throw new SeedanceClientError(`seedance_task_failed:${task.status}`)
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }
  throw new SeedanceClientError("seedance_task_timeout")
}

export async function downloadSeedanceVideo(videoUrl: string, outputPath: string) {
  const response = await fetch(videoUrl, {
    signal: AbortSignal.timeout(180_000),
  })
  if (!response.ok) {
    throw new SeedanceClientError(`seedance_download_http_${response.status}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, buffer)
  return {
    bytes: buffer.byteLength,
  }
}
