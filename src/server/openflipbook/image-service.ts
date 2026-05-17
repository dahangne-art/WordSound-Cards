import "server-only"

import { persistImageBuffer } from "@/src/server/integrations/storage"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"

const DEFAULT_FLX_BASE_URL = "http://flxapi.cc"
const DEFAULT_1024_BASE_URL = "https://1024token.one/v1"
const DEFAULT_IMAGE_MODEL = "gpt-image-2"
const DEFAULT_IMAGE_TIMEOUT_MS = 300_000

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

function buildEndpoint(baseUrl: string, pathname: string) {
  const normalized = baseUrl.replace(/\/+$/, "")
  if (normalized.endsWith("/v1")) return `${normalized}${pathname}`
  return `${normalized}/v1${pathname}`
}

function sniffImageMediaType(buffer: Buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return "image/png"
  }
  if (buffer.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))) {
    return "image/jpeg"
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp"
  }
  return "image/png"
}

function parseBase64Image(value: string) {
  const match = value.match(/^data:([^;]+);base64,(.*)$/)
  const buffer = Buffer.from(match ? match[2] : value, "base64")
  return {
    buffer,
    mediaType: match?.[1] ?? sniffImageMediaType(buffer),
  }
}

function tryReadResponseText(value: unknown) {
  if (typeof value === "string") return value.slice(0, 700)
  try {
    return JSON.stringify(value).slice(0, 700)
  } catch {
    return String(value).slice(0, 700)
  }
}

export class OpenFlipbookImageServiceError extends Error {
  exposeMessage: string

  constructor(message: string, exposeMessage = "OpenFlipbook 图片生成失败") {
    super(message)
    this.name = "OpenFlipbookImageServiceError"
    this.exposeMessage = exposeMessage
  }
}

function getFlxImageConfig() {
  return {
    baseUrl: readEnvWithFallback(["FLX_IMAGE_BASE_URL"], DEFAULT_FLX_BASE_URL),
    apiKey: readEnv("FLX_IMAGE_API_KEY"),
    model: readEnvWithFallback(["FLX_IMAGE_MODEL"], DEFAULT_IMAGE_MODEL),
    timeoutMs: readTimeout("FLX_IMAGE_TIMEOUT_MS", DEFAULT_IMAGE_TIMEOUT_MS),
  }
}

function getLegacyImageConfig() {
  return {
    baseUrl: readEnvWithFallback(
      ["OPENFLIPBOOK_IMAGE_BASE_URL", "LAYER_DEMO_IMAGE_BASE_URL", "OPENAI_IMAGE_BASE_URL"],
      DEFAULT_1024_BASE_URL,
    ),
    apiKey: readEnv(
      "OPENFLIPBOOK_IMAGE_API_KEY",
      "LAYER_DEMO_IMAGE_API_KEY",
      "OPENAI_IMAGE_API_KEY",
      "GPT_IMAGE_API_KEY",
    ),
    model: readEnvWithFallback(
      ["OPENFLIPBOOK_IMAGE_MODEL", "LAYER_DEMO_IMAGE_MODEL", "OPENAI_IMAGE_MODEL"],
      DEFAULT_IMAGE_MODEL,
    ),
    timeoutMs: readTimeout("OPENFLIPBOOK_IMAGE_TIMEOUT_MS", DEFAULT_IMAGE_TIMEOUT_MS),
  }
}

type OpenFlipbookImageConfig = ReturnType<typeof getFlxImageConfig>

function uniqueImageConfigs(configs: OpenFlipbookImageConfig[]) {
  const seen = new Set<string>()
  return configs.filter((config) => {
    const key = `${config.baseUrl}|${config.apiKey}|${config.model}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function getOpenFlipbookImageConfigs() {
  const configs: OpenFlipbookImageConfig[] = []
  const flx = getFlxImageConfig()
  if (readBoolean("FLX_IMAGE_ENABLED", true) && flx.apiKey) {
    configs.push(flx)
  }

  configs.push(getLegacyImageConfig())
  return uniqueImageConfigs(configs)
}

export function getOpenFlipbookImageConfig() {
  return getOpenFlipbookImageConfigs()[0] ?? getLegacyImageConfig()
}

export async function generateOpenFlipbookImage(input: {
  prompt: string
  directorySegments: string[]
  fileName: string
  size?: string
}) {
  const configs = getOpenFlipbookImageConfigs()
  if (!configs.some((config) => config.apiKey)) {
    throw new OpenFlipbookImageServiceError(
      "missing_openflipbook_image_api_key",
      "OpenFlipbook 图片 API Key 未配置",
    )
  }

  let lastError = "image_request_failed"
  for (const config of configs) {
    if (!config.apiKey) continue

    let response: Response
    try {
      response = await fetch(buildEndpoint(config.baseUrl, "/images/generations"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          prompt: input.prompt,
          size: input.size ?? "1536x864",
          response_format: "b64_json",
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      })
    } catch (error) {
      lastError = error instanceof Error ? error.message : "image_request_failed"
      console.warn("[openflipbook] image request failed, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
        error: lastError,
      })
      continue
    }

    const contentType = response.headers.get("content-type") ?? ""
    const data: unknown = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "")

    if (!response.ok) {
      lastError = `image_http_${response.status}:${tryReadResponseText(data)}`
      console.warn("[openflipbook] image upstream error, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
        status: response.status,
        body: tryReadResponseText(data),
      })
      continue
    }

    const first = Array.isArray((data as { data?: unknown[] } | null)?.data)
      ? (data as { data: unknown[] }).data[0]
      : null
    const b64 =
      first && typeof first === "object"
        ? (first as { b64_json?: unknown }).b64_json
        : null
    const url =
      first && typeof first === "object"
        ? (first as { url?: unknown }).url
        : null

    let asset: { buffer: Buffer; mediaType: string }
    if (typeof b64 === "string" && b64.trim()) {
      asset = parseBase64Image(b64)
    } else if (typeof url === "string" && url.trim()) {
      try {
        asset = await resolveImageAsset(url)
      } catch (error) {
        lastError = error instanceof Error ? error.message : "image_download_failed"
        console.warn("[openflipbook] image download failed, trying next gateway:", {
          model: config.model,
          baseUrl: config.baseUrl,
          error: lastError,
        })
        continue
      }
    } else {
      lastError = "image_missing_payload"
      console.warn("[openflipbook] image missing payload, trying next gateway:", {
        model: config.model,
        baseUrl: config.baseUrl,
        body: tryReadResponseText(data),
      })
      continue
    }

    const imageUrl = await persistImageBuffer({
      buffer: asset.buffer,
      mediaType: asset.mediaType,
      directorySegments: input.directorySegments,
      fileName: input.fileName,
    })
    return {
      imageUrl,
      buffer: asset.buffer,
      mediaType: asset.mediaType,
      model: config.model,
    }
  }

  throw new OpenFlipbookImageServiceError(
    lastError,
    "OpenFlipbook 图片生成失败",
  )
}
