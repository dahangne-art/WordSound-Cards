import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { createKlingHeaders, readKlingConfig } from "@/src/server/integrations/video/kling-auth"

export class KlingClientError extends Error {
  exposeMessage: string

  constructor(message: string, exposeMessage = "可灵视频生成失败，已使用本地转场兜底") {
    super(message)
    this.name = "KlingClientError"
    this.exposeMessage = exposeMessage
  }
}

export type KlingImageToVideoInput = {
  startImageUrl: string
  endImageUrl: string
  prompt: string
  duration: number
  mode: string
}

function buildEndpoint(pathname: string, baseUrl?: string) {
  const config = readKlingConfig()
  return `${(baseUrl ?? config.baseUrl).replace(/\/+$/, "")}${pathname}`
}

function sanitizeUpstreamError(value: unknown) {
  if (!value) return ""
  try {
    return JSON.stringify(value)
      .replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]")
      .slice(0, 240)
  } catch {
    return String(value).slice(0, 240)
  }
}

async function klingImageInput(value: string) {
  if (/^https?:\/\//i.test(value)) return value
  const asset = await resolveImageAsset(value)
  return asset.buffer.toString("base64")
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}

function extractTaskId(data: unknown) {
  const record = data as Record<string, unknown>
  const nested = record?.data as Record<string, unknown> | undefined
  return firstString(
    record?.task_id,
    record?.taskId,
    record?.id,
    nested?.task_id,
    nested?.taskId,
    nested?.id,
  )
}

function taskEndpoint(config: ReturnType<typeof readKlingConfig>) {
  return config.endpoint === "omni" ? "/v1/videos/omni-video" : "/v1/videos/image2video"
}

function extractStatus(data: unknown) {
  const record = data as Record<string, unknown>
  const nested = record?.data as Record<string, unknown> | undefined
  return firstString(
    record?.task_status,
    record?.status,
    nested?.task_status,
    nested?.status,
  ).toLowerCase()
}

function extractVideoUrl(data: unknown) {
  const record = data as Record<string, unknown>
  const nested = record?.data as Record<string, unknown> | undefined
  const videos =
    (Array.isArray(record?.videos) ? record.videos : undefined) ??
    (Array.isArray(nested?.videos) ? nested.videos : undefined) ??
    (Array.isArray(nested?.task_result)
      ? nested.task_result
      : undefined)
  const firstVideo = videos?.[0] as Record<string, unknown> | undefined
  const taskResult = nested?.task_result as Record<string, unknown> | undefined
  return firstString(
    record?.video_url,
    record?.url,
    nested?.video_url,
    nested?.url,
    firstVideo?.url,
    firstVideo?.video_url,
    taskResult?.video_url,
    taskResult?.url,
  )
}

async function readJsonOrText(response: Response) {
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return response.json().catch(() => null)
  }
  return response.text().catch(() => "")
}

function shouldTryNextBaseUrl(error: unknown) {
  return (
    error instanceof KlingClientError &&
    /access key not found|Auth failed|kling_submit_http_401/i.test(error.message)
  )
}

async function submitKlingImageToVideoAtBaseUrl(
  input: KlingImageToVideoInput,
  baseUrl: string,
  image: string,
  imageTail: string,
) {
  const config = readKlingConfig()
  const endpoint = taskEndpoint(config)
  const body =
    config.endpoint === "omni"
      ? {
          model_name: config.model,
          duration: String(input.duration),
          mode: input.mode,
          aspect_ratio: "16:9",
          prompt: input.prompt,
          image_list: [
            {
              image_url: image,
              type: "first_frame",
            },
            {
              image_url: imageTail,
              type: "end_frame",
            },
          ],
        }
      : {
          model_name: config.model,
          mode: input.mode,
          duration: String(input.duration),
          prompt: input.prompt,
          image,
          image_tail: imageTail,
        }
  const response = await fetch(buildEndpoint(endpoint, baseUrl), {
    method: "POST",
    headers: createKlingHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Math.min(config.timeoutMs, 120_000)),
  })
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new KlingClientError(
      `kling_submit_http_${response.status}:${sanitizeUpstreamError(data)}`,
    )
  }
  const taskId = extractTaskId(data)
  if (!taskId) {
    throw new KlingClientError(`kling_submit_missing_task:${sanitizeUpstreamError(data)}`)
  }
  return {
    taskId,
    rawStatus: extractStatus(data),
    baseUrl,
  }
}

export async function submitKlingImageToVideo(input: KlingImageToVideoInput) {
  const config = readKlingConfig()
  const image = await klingImageInput(input.startImageUrl)
  const imageTail = await klingImageInput(input.endImageUrl)
  const baseUrls = [config.baseUrl, ...config.fallbackBaseUrls]
  let lastError: unknown
  for (const baseUrl of baseUrls) {
    try {
      return await submitKlingImageToVideoAtBaseUrl(input, baseUrl, image, imageTail)
    } catch (error) {
      lastError = error
      if (!shouldTryNextBaseUrl(error)) {
        throw error
      }
    }
  }
  throw lastError
}

export async function getKlingVideoTask(taskId: string, baseUrl?: string) {
  const config = readKlingConfig()
  const response = await fetch(
    buildEndpoint(`${taskEndpoint(config)}/${encodeURIComponent(taskId)}`, baseUrl),
    {
      method: "GET",
      headers: createKlingHeaders(),
      signal: AbortSignal.timeout(60_000),
    },
  )
  const data = await readJsonOrText(response)
  if (!response.ok) {
    throw new KlingClientError(
      `kling_task_http_${response.status}:${sanitizeUpstreamError(data)}`,
    )
  }
  return {
    status: extractStatus(data),
    videoUrl: extractVideoUrl(data),
  }
}

export async function waitForKlingVideo(taskId: string, options?: {
  timeoutMs?: number
  pollIntervalMs?: number
  baseUrl?: string
}) {
  const config = readKlingConfig()
  const timeoutMs = options?.timeoutMs ?? config.timeoutMs
  const pollIntervalMs = options?.pollIntervalMs ?? config.pollIntervalMs
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const task = await getKlingVideoTask(taskId, options?.baseUrl)
    if (task.videoUrl && ["succeed", "succeeded", "success", "completed"].includes(task.status)) {
      return task
    }
    if (task.videoUrl && !task.status) {
      return task
    }
    if (["failed", "fail", "error", "canceled", "cancelled"].includes(task.status)) {
      throw new KlingClientError(`kling_task_failed:${task.status}`)
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }
  throw new KlingClientError("kling_task_timeout")
}

export async function downloadKlingVideo(videoUrl: string, outputPath: string) {
  const response = await fetch(videoUrl, {
    signal: AbortSignal.timeout(180_000),
  })
  if (!response.ok) {
    throw new KlingClientError(`kling_download_http_${response.status}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, buffer)
  return {
    bytes: buffer.byteLength,
  }
}
