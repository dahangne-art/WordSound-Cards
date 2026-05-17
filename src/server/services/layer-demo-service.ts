import "server-only"

import { createHash, randomUUID } from "node:crypto"
import * as z from "zod"

import {
  buildLayerDemoImagePrompt,
  buildLayerDemoVisionPrompt,
} from "@/src/server/integrations/ai/layer-demo-prompts"
import { runAutoLabelEngine } from "@/src/server/autolabel/autolabel-engine"
import { persistImageBuffer } from "@/src/server/integrations/storage"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { beijingYearMonth, nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoBox,
  LayerDemoDiagnostics,
  LayerDemoHotspot,
  LayerDemoHotspotDetail,
  LayerDemoPage,
} from "@/types/layer-demo"

const DEFAULT_FLX_BASE_URL = "http://flxapi.cc"
const DEFAULT_1024_BASE_URL = "https://1024token.one/v1"
const DEFAULT_IMAGE_BASE_URL = DEFAULT_FLX_BASE_URL
const DEFAULT_IMAGE_MODEL = "gpt-image-2"
const DEFAULT_IMAGE_TIMEOUT_MS = 300_000
const DEFAULT_VISION_BASE_URL = DEFAULT_FLX_BASE_URL
const DEFAULT_VISION_MODEL = "gpt-5.5"
const DEFAULT_VISION_TIMEOUT_MS = 120_000
const IMAGE_SIZE = "1536x864"
const IMAGE_WIDTH = 1536
const IMAGE_HEIGHT = 864
const PROMPT_MAX_LENGTH = 120
const MIN_AREA = 0.006
const MAX_AREA = 0.28
const MIN_SIDE = 0.035
const MAX_SIDE = 0.75
const MIN_CONFIDENCE = 0.45
const MAX_IOU = 0.55
const DEFAULT_MAX_HOTSPOTS = 6
const IDEAL_HOTSPOT_AREA = 0.08
const MAX_LABEL_LENGTH = 60
const MAX_GROUNDING_PHRASE_LENGTH = 80
const MAX_SENTENCE_LENGTH = 180
const MAX_ZH_LENGTH = 120
const MAX_NEXT_PROMPT_LENGTH = 240
const MAX_REASON_LENGTH = 180
const MAX_DETAIL_TITLE_LENGTH = 80
const MAX_DETAIL_SUMMARY_LENGTH = 260
const MAX_DETAIL_USE_CASE_LENGTH = 220
const MAX_DETAIL_BULLET_LENGTH = 160
const MAX_DETAIL_WORD_LENGTH = 70
const MAX_DETAIL_EXAMPLE_LENGTH = 180

class LayerDemoError extends Error {
  status: number
  exposeMessage: string

  constructor(
    message: string,
    options?: {
      status?: number
      exposeMessage?: string
    },
  ) {
    super(message)
    this.name = "LayerDemoError"
    this.status = options?.status ?? 500
    this.exposeMessage = options?.exposeMessage ?? "生成失败，请稍后重试"
  }
}

const visionHotspotSchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  zhLabel: z.string().optional(),
  category: z.string().optional(),
  groundingPhrase: z.string().optional(),
  bbox: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    w: z.number().finite(),
    h: z.number().finite(),
  }),
  sentence: z.string(),
  zh: z.string(),
  nextPrompt: z.string(),
  confidence: z.number().finite().optional(),
  reason: z.string().optional(),
  pronunciationText: z.string().optional(),
  contextNote: z.string().optional(),
  detailPagePrompt: z.string().optional(),
  detail: z
    .object({
      title: z.string().optional(),
      summary: z.string().optional(),
      useCase: z.string().optional(),
      vocabulary: z
        .array(
          z.object({
            word: z.string().optional(),
            phonetic: z.string().optional(),
            meaning: z.string().optional(),
            zh: z.string().optional(),
            example: z.string().optional(),
          }),
        )
        .optional(),
      detailBullets: z.array(z.string()).optional(),
      nextPageTitle: z.string().optional(),
    })
    .optional(),
  learningOverlay: z
    .object({
      zhName: z.string().optional(),
      enName: z.string().optional(),
      category: z.string().optional(),
      pronunciationText: z.string().optional(),
      simpleEnglishSentence: z.string().optional(),
      chineseTranslation: z.string().optional(),
      contextNote: z.string().optional(),
      usefulVocabulary: z
        .array(
          z.object({
            word: z.string().optional(),
            zh: z.string().optional(),
            example: z.string().optional(),
          }),
        )
        .optional(),
      detailBullets: z.array(z.string()).optional(),
      nextPageTitle: z.string().optional(),
    })
    .optional(),
})

const visionResponseSchema = z.object({
  hotspots: z.array(visionHotspotSchema).default([]),
})

type VisionHotspot = z.infer<typeof visionHotspotSchema>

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

function readPositiveInteger(name: string, fallback: number) {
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
      ["LAYER_DEMO_IMAGE_BASE_URL", "OPENAI_IMAGE_BASE_URL", "GPT_IMAGE_BASE_URL"],
      DEFAULT_1024_BASE_URL,
    ),
    apiKey: readEnv(
      "LAYER_DEMO_IMAGE_API_KEY",
      "OPENAI_IMAGE_API_KEY",
      "GPT_IMAGE_API_KEY",
    ),
    model: readEnvWithFallback(
      ["LAYER_DEMO_IMAGE_MODEL", "OPENAI_IMAGE_MODEL", "GPT_IMAGE_MODEL"],
      DEFAULT_IMAGE_MODEL,
    ),
    timeoutMs: readTimeout("LAYER_DEMO_IMAGE_TIMEOUT_MS", DEFAULT_IMAGE_TIMEOUT_MS),
  }
}

type ImageConfig = ReturnType<typeof getFlxImageConfig>

function uniqueImageConfigs(configs: ImageConfig[]) {
  const seen = new Set<string>()
  return configs.filter((config) => {
    const key = `${config.baseUrl}|${config.apiKey}|${config.model}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function getImageConfigs() {
  const configs: ImageConfig[] = []
  const flx = getFlxImageConfig()
  if (readBoolean("FLX_IMAGE_ENABLED", true) && flx.apiKey) {
    configs.push(flx)
  }

  const legacy = getLegacyImageConfig()
  configs.push(legacy)
  return uniqueImageConfigs(configs)
}

function getFlxVisionConfig() {
  return {
    baseUrl: readEnvWithFallback(["FLX_IMAGE_BASE_URL"], DEFAULT_VISION_BASE_URL),
    apiKey: readEnv("FLX_IMAGE_API_KEY"),
    model: readEnvWithFallback(
      ["LAYER_DEMO_VISION_MODEL", "ITHNIK_TEXT_MODEL", "NEWAPI_DEEPSEEK_TEXT_MODEL"],
      DEFAULT_VISION_MODEL,
    ),
    timeoutMs: readTimeout(
      "LAYER_DEMO_VISION_TIMEOUT_MS",
      DEFAULT_VISION_TIMEOUT_MS,
    ),
  }
}

function getLegacyVisionConfig() {
  return {
    baseUrl: readEnvWithFallback(
      [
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
      "LAYER_DEMO_VISION_API_KEY",
      "OPENAI_IMAGE_API_KEY",
      "GPT_IMAGE_API_KEY",
      "ITHNIK_TEXT_API_KEY",
      "ITHNIK_API_KEY",
      "NEWAPI_API_KEY",
    ),
    model: readEnvWithFallback(
      ["LAYER_DEMO_VISION_MODEL", "ITHNIK_TEXT_MODEL", "NEWAPI_DEEPSEEK_TEXT_MODEL"],
      DEFAULT_VISION_MODEL,
    ),
    timeoutMs: readTimeout(
      "LAYER_DEMO_VISION_TIMEOUT_MS",
      DEFAULT_VISION_TIMEOUT_MS,
    ),
  }
}

type VisionConfig = ReturnType<typeof getFlxVisionConfig>

function uniqueVisionConfigs(configs: VisionConfig[]) {
  const seen = new Set<string>()
  return configs.filter((config) => {
    const key = `${config.baseUrl}|${config.apiKey}|${config.model}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function getVisionConfigs() {
  const configs: VisionConfig[] = []
  const flx = getFlxVisionConfig()
  if (readBoolean("FLX_IMAGE_ENABLED", true) && flx.apiKey) {
    configs.push(flx)
  }

  const primary = getLegacyVisionConfig()
  configs.push(primary)

  if (primary.apiKey && primary.model !== DEFAULT_VISION_MODEL) {
    configs.push({
      ...primary,
      model: DEFAULT_VISION_MODEL,
    })
  }

  const newApiKey = readEnv("LAYER_DEMO_VISION_FALLBACK_API_KEY", "NEWAPI_API_KEY")
  const newApiBaseUrl = readEnvWithFallback(
    ["LAYER_DEMO_VISION_FALLBACK_BASE_URL", "NEWAPI_BASE_URL"],
    "",
  )
  if (newApiKey && newApiBaseUrl) {
    configs.push({
      baseUrl: newApiBaseUrl,
      apiKey: newApiKey,
      model: readEnvWithFallback(
        ["LAYER_DEMO_VISION_FALLBACK_MODEL", "NEWAPI_VISION_MODEL"],
        "gemini-2.5-flash",
      ),
      timeoutMs: primary.timeoutMs,
    })
  }

  return uniqueVisionConfigs(configs)
}

function buildEndpoint(baseUrl: string, path: string) {
  const normalized = baseUrl.replace(/\/+$/, "")
  if (normalized.endsWith("/v1")) {
    return `${normalized}${path}`
  }
  return `${normalized}/v1${path}`
}

function sanitizePrompt(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim()
}

function assertPrompt(value: string) {
  const prompt = sanitizePrompt(value)
  if (!prompt) {
    throw new LayerDemoError("prompt is empty", {
      status: 400,
      exposeMessage: "请输入场景或主题",
    })
  }
  if (prompt.length > PROMPT_MAX_LENGTH) {
    throw new LayerDemoError("prompt too long", {
      status: 400,
      exposeMessage: `主题最多 ${PROMPT_MAX_LENGTH} 个字符`,
    })
  }
  return prompt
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
  if (buffer.subarray(0, 3).toString("ascii") === "GIF") {
    return "image/gif"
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

function bufferToDataUrl(buffer: Buffer, mediaType = "image/png") {
  return `data:${mediaType};base64,${buffer.toString("base64")}`
}

function tryReadResponseText(value: unknown) {
  if (typeof value === "string") return value.slice(0, 700)
  try {
    return JSON.stringify(value).slice(0, 700)
  } catch {
    return String(value).slice(0, 700)
  }
}

function isTimeoutError(error: unknown) {
  return (
    error instanceof DOMException && error.name === "TimeoutError"
  ) || (error instanceof Error && error.name === "TimeoutError")
}

async function generateImage(input: {
  prompt: string
  pageId: string
  referenceImageUrls?: string[]
  storage?: {
    directorySegments?: string[]
    fileName?: string
  }
}): Promise<{
  imageUrl: string
  buffer: Buffer
  mediaType: string
  model: string
}> {
  const configs = getImageConfigs()
  const primaryModel = configs[0]?.model ?? DEFAULT_IMAGE_MODEL
  if (!configs.some((config) => config.apiKey)) {
    throw new LayerDemoError("missing LAYER_DEMO_IMAGE_API_KEY", {
      exposeMessage: "Layer Demo 图片生成 API Key 未配置",
    })
  }

  async function requestImage(
    config: ImageConfig,
    body: Record<string, unknown>,
  ) {
    return fetch(buildEndpoint(config.baseUrl, "/images/generations"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    })
  }

  const referenceImages = input.referenceImageUrls?.length
    ? await Promise.all(
        input.referenceImageUrls.slice(0, 2).map(async (imageUrl) => {
          const asset = await resolveImageAsset(imageUrl)
          return asset.buffer.toString("base64")
        }),
      ).catch((error) => {
        console.warn("[layer-demo] image reference read failed:", {
          stage: "image_reference",
          model: primaryModel,
          error: error instanceof Error ? error.message : String(error),
        })
        return [] as string[]
      })
    : []

  let lastError: unknown = null
  for (const config of configs) {
    const startedAt = Date.now()
    if (!config.apiKey) {
      console.warn("[layer-demo] image gateway skipped:", {
        stage: "image_generation",
        model: config.model,
        baseUrl: config.baseUrl,
        reason: "missing_api_key",
      })
      continue
    }

    let response: Response
    const baseBody: Record<string, unknown> = {
      model: config.model,
      prompt: input.prompt,
      size: IMAGE_SIZE,
      response_format: "b64_json",
    }

    try {
      if (referenceImages.length) {
        try {
          response = await requestImage(config, {
            ...baseBody,
            image:
              referenceImages.length === 1 ? referenceImages[0] : referenceImages,
          })
          if (!response.ok) {
            console.warn("[layer-demo] image reference upstream rejected, retrying text-only:", {
              stage: "image_generation",
              model: config.model,
              baseUrl: config.baseUrl,
              status: response.status,
            })
            response = await requestImage(config, baseBody)
          }
        } catch (error) {
          console.warn("[layer-demo] image reference request failed:", {
            stage: "image_generation",
            model: config.model,
            baseUrl: config.baseUrl,
            error: error instanceof Error ? error.message : String(error),
          })
          response = await requestImage(config, baseBody)
        }
      } else {
        response = await requestImage(config, baseBody)
      }
    } catch (error) {
      lastError = error
      console.warn("[layer-demo] image request failed, trying next gateway:", {
        stage: "image_generation",
        model: config.model,
        baseUrl: config.baseUrl,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      continue
    }

    let data: unknown
    const contentType = response.headers.get("content-type") ?? ""
    if (contentType.includes("application/json")) {
      data = await response.json().catch(() => null)
    } else {
      data = await response.text().catch(() => "")
    }

    if (!response.ok) {
      lastError = new Error(`image upstream HTTP ${response.status}`)
      console.warn("[layer-demo] image upstream error, trying next gateway:", {
        stage: "image_generation",
        status: response.status,
        model: config.model,
        baseUrl: config.baseUrl,
        requestId:
          response.headers.get("x-request-id") ??
          response.headers.get("openai-request-id") ??
          null,
        durationMs: Date.now() - startedAt,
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
      first && typeof first === "object" ? (first as { url?: unknown }).url : null

    let asset: { buffer: Buffer; mediaType: string }
    if (typeof b64 === "string" && b64.trim()) {
      asset = parseBase64Image(b64)
    } else if (typeof url === "string" && url.trim()) {
      try {
        asset = await resolveImageAsset(url)
      } catch (error) {
        lastError = error
        console.warn("[layer-demo] image download failed, trying next gateway:", {
          stage: "image_download",
          model: config.model,
          baseUrl: config.baseUrl,
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error),
        })
        continue
      }
    } else {
      lastError = new Error("image upstream returned no image")
      console.warn("[layer-demo] image upstream missing image, trying next gateway:", {
        stage: "image_generation",
        model: config.model,
        baseUrl: config.baseUrl,
        durationMs: Date.now() - startedAt,
        body: tryReadResponseText(data),
      })
      continue
    }

    const { year, month } = beijingYearMonth()
    const imageUrl = await persistImageBuffer({
      buffer: asset.buffer,
      mediaType: asset.mediaType,
      directorySegments: input.storage?.directorySegments ?? [
        "uploads",
        "layer-demo",
        year,
        month,
      ],
      fileName: input.storage?.fileName ?? input.pageId,
    })

    return {
      imageUrl,
      buffer: asset.buffer,
      mediaType: asset.mediaType,
      model: config.model,
    }
  }

  console.error("[layer-demo] image failed across gateways:", {
    stage: "image_generation",
    error: lastError instanceof Error ? lastError.message : String(lastError),
  })
  throw new LayerDemoError("image request failed", {
    exposeMessage: isTimeoutError(lastError)
      ? "图片生成超时，请稍后重试"
      : "图片生成失败，请稍后重试",
  })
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
        const record = item as { text?: unknown; type?: unknown }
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
    // Fall through to object slicing.
  }

  const start = withoutFence.indexOf("{")
  const end = withoutFence.lastIndexOf("}")
  if (start < 0 || end <= start) return null

  try {
    return JSON.parse(withoutFence.slice(start, end + 1)) as unknown
  } catch {
    return null
  }
}

async function analyzeHotspots(input: {
  userPrompt: string
  imagePrompt: string
  imageDataUrl: string
  visionPrompt?: string
  retryHint?: string
}): Promise<{
  rawHotspots: VisionHotspot[]
  model: string
  warnings: string[]
}> {
  const warnings: string[] = []
  const configs = getVisionConfigs()
  if (!configs.some((config) => config.apiKey)) {
    warnings.push("missing_vision_api_key")
    return {
      rawHotspots: [],
      model: configs[0]?.model ?? DEFAULT_VISION_MODEL,
      warnings,
    }
  }

  let lastModel = configs[0]?.model ?? DEFAULT_VISION_MODEL
  for (const [index, config] of configs.entries()) {
    const startedAt = Date.now()
    lastModel = config.model
    if (!config.apiKey) {
      warnings.push(`vision_missing_api_key:${config.model}`)
      continue
    }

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
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: [
                    input.visionPrompt ??
                      buildLayerDemoVisionPrompt({
                        userPrompt: input.userPrompt,
                        imagePrompt: input.imagePrompt,
                      }),
                    input.retryHint
                      ? `\nRetry instruction: ${input.retryHint}`
                      : "",
                  ].join(""),
                },
                {
                  type: "image_url",
                  image_url: {
                    url: input.imageDataUrl,
                  },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      })
    } catch (error) {
      console.warn("[layer-demo] vision request failed:", {
        stage: "vision_analysis",
        model: config.model,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      warnings.push(
        `${isTimeoutError(error) ? "vision_timeout" : "vision_request_failed"}:${config.model}`,
      )
      continue
    }

    let data: unknown
    const contentType = response.headers.get("content-type") ?? ""
    if (contentType.includes("application/json")) {
      data = await response.json().catch(() => null)
    } else {
      data = await response.text().catch(() => "")
    }

    if (!response.ok) {
      console.error("[layer-demo] vision upstream error:", {
        stage: "vision_analysis",
        status: response.status,
        model: config.model,
        requestId:
          response.headers.get("x-request-id") ??
          response.headers.get("openai-request-id") ??
          null,
        durationMs: Date.now() - startedAt,
        body: tryReadResponseText(data),
      })
      warnings.push(`vision_http_${response.status}:${config.model}`)
      continue
    }

    const text = extractAssistantText(data)
    if (!text) {
      console.warn("[layer-demo] vision missing text:", {
        stage: "vision_analysis",
        model: config.model,
        durationMs: Date.now() - startedAt,
      })
      warnings.push(`vision_missing_text:${config.model}`)
      continue
    }

    const json = extractJsonObject(text)
    if (!json) {
      console.warn("[layer-demo] vision JSON parse failed:", {
        stage: "vision_analysis",
        model: config.model,
        durationMs: Date.now() - startedAt,
        text: text.slice(0, 700),
      })
      warnings.push(`vision_json_parse_failed:${config.model}`)
      continue
    }

    const parsed = visionResponseSchema.safeParse(json)
    if (!parsed.success) {
      console.warn("[layer-demo] vision schema mismatch:", {
        stage: "vision_analysis",
        model: config.model,
        durationMs: Date.now() - startedAt,
        issues: parsed.error.issues,
        text: text.slice(0, 700),
      })
      warnings.push(`vision_schema_mismatch:${config.model}`)
      continue
    }

    if (index > 0) {
      warnings.push(`vision_fallback_used:${config.model}`)
    }
    return {
      rawHotspots: parsed.data.hotspots,
      model: config.model,
      warnings,
    }
  }

  return {
    rawHotspots: [],
    model: lastModel,
    warnings,
  }
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function normalizeBox(box: LayerDemoBox): LayerDemoBox | null {
  const x = clamp01(box.x)
  const y = clamp01(box.y)
  const w = clamp01(box.w)
  const h = clamp01(box.h)
  if (w <= 0 || h <= 0) return null
  return {
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
  }
}

function boxArea(box: LayerDemoBox) {
  return box.w * box.h
}

function areaDistance(box: LayerDemoBox) {
  return Math.abs(boxArea(box) - IDEAL_HOTSPOT_AREA)
}

function boxIou(a: LayerDemoBox, b: LayerDemoBox) {
  const left = Math.max(a.x, b.x)
  const top = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.w, b.x + b.w)
  const bottom = Math.min(a.y + a.h, b.y + b.h)
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const intersection = width * height
  if (intersection <= 0) return 0
  return intersection / (boxArea(a) + boxArea(b) - intersection)
}

function kebabCase(value: string) {
  const normalized = value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return normalized || "hotspot"
}

function hashSuffix(value: string) {
  return createHash("sha1").update(value).digest("hex").slice(0, 8)
}

function cleanText(value: string | undefined, fallback = "", maxLength = 120) {
  return (value ?? fallback)
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
}

function buildFallbackDetail(input: {
  label: string
  zhLabel: string
  sentence: string
  zh: string
  nextPrompt: string
}): LayerDemoHotspotDetail {
  return {
    title: input.label,
    summary: `${input.label} is a useful object to learn in this scene.`,
    useCase: input.zh || input.zhLabel,
    vocabulary: [
      {
        word: input.label,
        meaning: input.zhLabel,
        zh: input.zhLabel,
        example: input.sentence,
      },
    ],
    detailBullets: [
      `Use this word when talking about ${input.label}.`,
      input.zh || `It is connected to ${input.zhLabel}.`,
    ],
    nextPageTitle: `${input.label} close-up`,
  }
}

function normalizeDetail(input: {
  raw: VisionHotspot["detail"]
  label: string
  zhLabel: string
  sentence: string
  zh: string
  nextPrompt: string
}): LayerDemoHotspotDetail {
  const fallback = buildFallbackDetail(input)
  const vocabulary = (input.raw?.vocabulary ?? [])
    .map((item) => {
      const word = cleanText(item.word, "", MAX_DETAIL_WORD_LENGTH)
      const zh = cleanText(item.zh, input.zhLabel, MAX_DETAIL_WORD_LENGTH)
      const example = cleanText(
        item.example,
        input.sentence,
        MAX_DETAIL_EXAMPLE_LENGTH,
      )
      if (!word || !zh || !example) return null
      const vocabularyItem: LayerDemoHotspotDetail["vocabulary"][number] = {
        word,
        ...(item.phonetic
          ? { phonetic: cleanText(item.phonetic, "", MAX_DETAIL_WORD_LENGTH) }
          : {}),
        meaning: cleanText(item.meaning, zh, MAX_DETAIL_WORD_LENGTH),
        zh,
        example,
      }
      return vocabularyItem
    })
    .filter((item): item is LayerDemoHotspotDetail["vocabulary"][number] => item !== null)
    .slice(0, 3)

  const detailBullets = (input.raw?.detailBullets ?? [])
    .map((item) => cleanText(item, "", MAX_DETAIL_BULLET_LENGTH))
    .filter(Boolean)
    .slice(0, 4)

  return {
    title: cleanText(input.raw?.title, fallback.title, MAX_DETAIL_TITLE_LENGTH),
    summary: cleanText(
      input.raw?.summary,
      fallback.summary,
      MAX_DETAIL_SUMMARY_LENGTH,
    ),
    useCase: cleanText(
      input.raw?.useCase,
      fallback.useCase,
      MAX_DETAIL_USE_CASE_LENGTH,
    ),
    vocabulary: vocabulary.length ? vocabulary : fallback.vocabulary,
    detailBullets: detailBullets.length >= 2 ? detailBullets : fallback.detailBullets,
    nextPageTitle: cleanText(
      input.raw?.nextPageTitle,
      fallback.nextPageTitle,
      MAX_DETAIL_TITLE_LENGTH,
    ),
  }
}

function normalizeLearningOverlay(input: {
  raw: VisionHotspot["learningOverlay"]
  label: string
  zhLabel: string
  category: string
  sentence: string
  zh: string
  detail: LayerDemoHotspotDetail
}) {
  const usefulVocabulary = (input.raw?.usefulVocabulary ?? [])
    .map((item) => {
      const word = cleanText(item.word, "", MAX_DETAIL_WORD_LENGTH)
      const zh = cleanText(item.zh, input.zhLabel, MAX_DETAIL_WORD_LENGTH)
      if (!word || !zh) return null
      return {
        word,
        zh,
        ...(item.example
          ? { example: cleanText(item.example, "", MAX_DETAIL_EXAMPLE_LENGTH) }
          : {}),
      }
    })
    .filter((item): item is { word: string; zh: string; example?: string } => item !== null)
    .slice(0, 4)

  const fallbackVocabulary = input.detail.vocabulary.slice(0, 4).map((item) => ({
    word: item.word,
    zh: item.zh || item.meaning || input.zhLabel,
    example: item.example,
  }))
  const detailBullets = (input.raw?.detailBullets ?? [])
    .map((item) => cleanText(item, "", MAX_DETAIL_BULLET_LENGTH))
    .filter(Boolean)
    .slice(0, 4)

  return {
    zhName: cleanText(input.raw?.zhName, input.zhLabel, MAX_LABEL_LENGTH),
    enName: cleanText(input.raw?.enName, input.label, MAX_LABEL_LENGTH),
    category: cleanText(input.raw?.category, input.category, MAX_LABEL_LENGTH),
    pronunciationText: cleanText(
      input.raw?.pronunciationText,
      input.label,
      MAX_LABEL_LENGTH,
    ),
    simpleEnglishSentence: cleanText(
      input.raw?.simpleEnglishSentence,
      input.sentence,
      MAX_SENTENCE_LENGTH,
    ),
    chineseTranslation: cleanText(
      input.raw?.chineseTranslation,
      input.zh,
      MAX_ZH_LENGTH,
    ),
    contextNote: cleanText(
      input.raw?.contextNote,
      input.detail.useCase || input.detail.summary,
      MAX_DETAIL_SUMMARY_LENGTH,
    ),
    usefulVocabulary: usefulVocabulary.length ? usefulVocabulary : fallbackVocabulary,
    detailBullets: detailBullets.length >= 2 ? detailBullets : input.detail.detailBullets,
    nextPageTitle: cleanText(
      input.raw?.nextPageTitle,
      input.detail.nextPageTitle,
      MAX_DETAIL_TITLE_LENGTH,
    ),
  }
}

function toHotspot(input: {
  raw: VisionHotspot
  index: number
}): LayerDemoHotspot | null {
  const label = cleanText(input.raw.label, "", MAX_LABEL_LENGTH)
  if (!label) return null

  const bbox = normalizeBox(input.raw.bbox)
  if (!bbox) return null

  const confidence = clamp01(input.raw.confidence ?? 0.65)
  const area = boxArea(bbox)
  if (area < MIN_AREA || area > MAX_AREA) return null
  if (bbox.w < MIN_SIDE || bbox.h < MIN_SIDE) return null
  if (bbox.w > MAX_SIDE || bbox.h > MAX_SIDE) return null
  if (confidence < MIN_CONFIDENCE) return null

  const idBase = kebabCase(cleanText(input.raw.id, label, MAX_LABEL_LENGTH))
  const zhLabel = cleanText(input.raw.zhLabel, label, MAX_LABEL_LENGTH)
  const sentence = cleanText(input.raw.sentence, label, MAX_SENTENCE_LENGTH)
  const zh = cleanText(input.raw.zh, input.raw.zhLabel ?? label, MAX_ZH_LENGTH)
  const nextPrompt = cleanText(
    input.raw.nextPrompt,
    `Create a detailed English learning page about ${label}.`,
    MAX_NEXT_PROMPT_LENGTH,
  )
  const category = cleanText(input.raw.category, "detail", MAX_LABEL_LENGTH)
  const detail = normalizeDetail({
    raw: input.raw.detail,
    label,
    zhLabel,
    sentence,
    zh,
    nextPrompt,
  })
  return {
    id: `${idBase}-${hashSuffix(`${label}:${input.index}`)}`,
    label,
    zhLabel,
    groundingPhrase: cleanText(
      input.raw.groundingPhrase,
      label,
      MAX_GROUNDING_PHRASE_LENGTH,
    ),
    bbox,
    sentence,
    zh,
    nextPrompt,
    confidence,
    ...(input.raw.reason
      ? { reason: cleanText(input.raw.reason, "", MAX_REASON_LENGTH) }
      : {}),
    category,
    ...(input.raw.pronunciationText
      ? { pronunciationText: cleanText(input.raw.pronunciationText, label, MAX_LABEL_LENGTH) }
      : {}),
    ...(input.raw.contextNote
      ? { contextNote: cleanText(input.raw.contextNote, "", MAX_DETAIL_SUMMARY_LENGTH) }
      : {}),
    ...(input.raw.detailPagePrompt
      ? { detailPagePrompt: cleanText(input.raw.detailPagePrompt, nextPrompt, MAX_NEXT_PROMPT_LENGTH) }
      : {}),
    detail,
    learningOverlay: normalizeLearningOverlay({
      raw: input.raw.learningOverlay,
      label,
      zhLabel,
      category,
      sentence,
      zh,
      detail,
    }),
    drill: {
      state: "idle",
    },
    source: "gpt_vision_bbox",
    status: "bbox_only",
  }
}

function filterHotspots(rawHotspots: VisionHotspot[], maxHotspots = DEFAULT_MAX_HOTSPOTS) {
  const candidates = rawHotspots
    .map((raw, index) => toHotspot({ raw, index }))
    .filter((item): item is LayerDemoHotspot => Boolean(item))
    .sort((a, b) => {
      const confidenceDelta = b.confidence - a.confidence
      if (Math.abs(confidenceDelta) > 0.001) return confidenceDelta
      return areaDistance(a.bbox) - areaDistance(b.bbox)
    })

  const selected: LayerDemoHotspot[] = []
  for (const candidate of candidates) {
    const overlaps = selected.some(
      (item) => boxIou(item.bbox, candidate.bbox) > MAX_IOU,
    )
    if (overlaps) continue
    selected.push(candidate)
    if (selected.length >= maxHotspots) break
  }

  return selected
}

export async function generateLayerDemoPage(input: {
  prompt: string
  pageId?: string
  imagePrompt?: string
  referenceImageUrls?: string[]
  visionPrompt?: string
  maxHotspots?: number
  imageStorage?: {
    directorySegments?: string[]
    fileName?: string
  }
  autoLabelStorage?: {
    maskDirectorySegments?: string[]
    cutoutDirectorySegments?: string[]
    metadataDirectorySegments?: string[]
  }
}): Promise<LayerDemoPage> {
  const result = await generateLayerDemoPageWorkflow(input)
  return result.page
}

export type LayerDemoBasePageGenerationResult = {
  pageId: string
  userPrompt: string
  imagePrompt: string
  imageResult: {
    imageUrl: string
    buffer: Buffer
    mediaType: string
    model: string
  }
  visionResult: {
    rawHotspots: VisionHotspot[]
    model: string
    warnings: string[]
  }
  candidateHotspots: LayerDemoHotspot[]
  basePage: LayerDemoPage
}

export async function generateLayerDemoBasePage(input: {
  prompt: string
  pageId?: string
  imagePrompt?: string
  referenceImageUrls?: string[]
  visionPrompt?: string
  maxHotspots?: number
  imageStorage?: {
    directorySegments?: string[]
    fileName?: string
  }
}): Promise<LayerDemoBasePageGenerationResult> {
  if (process.env.LAYER_DEMO_ENABLED?.toLowerCase() === "false") {
    throw new LayerDemoError("layer demo disabled", {
      status: 403,
      exposeMessage: "Layer Demo 暂未启用",
    })
  }

  const userPrompt = assertPrompt(input.prompt)
  const pageId = input.pageId ?? `ld_${randomUUID()}`
  const imagePrompt = input.imagePrompt ?? buildLayerDemoImagePrompt(userPrompt)
  const imageResult = await generateImage({
    prompt: imagePrompt,
    pageId,
    referenceImageUrls: input.referenceImageUrls,
    storage: input.imageStorage,
  })
  const imageDataUrl = bufferToDataUrl(imageResult.buffer, imageResult.mediaType)
  let visionResult = await analyzeHotspots({
    userPrompt,
    imagePrompt,
    imageDataUrl,
    visionPrompt: input.visionPrompt,
  })
  if (visionResult.rawHotspots.length < 3) {
    const retryResult = await analyzeHotspots({
      userPrompt,
      imagePrompt,
      imageDataUrl,
      visionPrompt: input.visionPrompt,
      retryHint:
        "The previous attempt returned too few objects. Find only concrete, visible, learnable foreground objects. Return at least 4 candidates if possible.",
    })
    visionResult = {
      rawHotspots:
        retryResult.rawHotspots.length > visionResult.rawHotspots.length
          ? retryResult.rawHotspots
          : visionResult.rawHotspots,
      model: visionResult.model,
      warnings: [
        ...visionResult.warnings,
        "vision_retry_for_too_few_objects",
        ...retryResult.warnings,
      ],
    }
  }
  const candidateHotspots = filterHotspots(
    visionResult.rawHotspots,
    Math.max(
      1,
      Math.min(
        8,
        input.maxHotspots ??
          readPositiveInteger("LAYER_DEMO_ROOT_MAX_HOTSPOTS", DEFAULT_MAX_HOTSPOTS),
      ),
    ),
  )
  const warnings = [...visionResult.warnings]
  if (candidateHotspots.length < 3) {
    warnings.push("too_few_hotspots")
  }

  const baseDiagnostics: LayerDemoDiagnostics = {
    imageModel: imageResult.model,
    visionModel: visionResult.model,
    createdAt: nowIso(),
    rawHotspotCount: visionResult.rawHotspots.length,
    filteredHotspotCount: candidateHotspots.length,
    warnings,
  }

  const basePage: LayerDemoPage = {
    id: pageId,
    userPrompt,
    imagePrompt,
    imageUrl: imageResult.imageUrl,
    imageWidth: IMAGE_WIDTH,
    imageHeight: IMAGE_HEIGHT,
    hotspots: candidateHotspots,
    diagnostics: baseDiagnostics,
  }

  return {
    pageId,
    userPrompt,
    imagePrompt,
    imageResult,
    visionResult,
    candidateHotspots,
    basePage,
  }
}

export async function enhanceLayerDemoPage(input: {
  page: LayerDemoPage
  imageBuffer: Buffer
  imageMediaType: string
  autoLabelStorage?: {
    maskDirectorySegments?: string[]
    cutoutDirectorySegments?: string[]
    metadataDirectorySegments?: string[]
  }
}): Promise<LayerDemoPage> {
  let autoLabelResult: Awaited<ReturnType<typeof runAutoLabelEngine>> | null = null
  try {
    autoLabelResult = await runAutoLabelEngine({
      pageId: input.page.id,
      userPrompt: input.page.userPrompt,
      imagePrompt: input.page.imagePrompt,
      imageUrl: input.page.imageUrl,
      imageBuffer: input.imageBuffer,
      imageMediaType: input.imageMediaType,
      imageWidth: IMAGE_WIDTH,
      imageHeight: IMAGE_HEIGHT,
      hotspots: input.page.hotspots,
      storage: input.autoLabelStorage,
    })
  } catch (error) {
    console.warn("[layer-demo] autolabel enhancement failed, using bbox fallback:", {
      pageId: input.page.id,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  if (!autoLabelResult) {
    return {
      ...input.page,
      diagnostics: {
        ...input.page.diagnostics,
        warnings: [
          ...input.page.diagnostics.warnings,
          "autolabel_failed_bbox_fallback",
        ],
      },
    }
  }

  const hotspots = autoLabelResult.hotspots
  const diagnostics: LayerDemoDiagnostics = {
    imageModel: input.page.diagnostics.imageModel,
    visionModel: input.page.diagnostics.visionModel,
    createdAt: nowIso(),
    rawHotspotCount: input.page.diagnostics.rawHotspotCount,
    filteredHotspotCount: hotspots.length,
    warnings: [
      ...input.page.diagnostics.warnings,
      ...autoLabelResult.diagnostics.warnings,
    ],
    autoLabel: autoLabelResult.diagnostics,
  }

  return {
    id: input.page.id,
    userPrompt: input.page.userPrompt,
    imagePrompt: input.page.imagePrompt,
    imageUrl: input.page.imageUrl,
    imageWidth: IMAGE_WIDTH,
    imageHeight: IMAGE_HEIGHT,
    hotspots,
    diagnostics,
  }
}

export async function generateLayerDemoPageWorkflow(input: {
  prompt: string
  pageId?: string
  imagePrompt?: string
  referenceImageUrls?: string[]
  visionPrompt?: string
  maxHotspots?: number
  imageStorage?: {
    directorySegments?: string[]
    fileName?: string
  }
  autoLabelStorage?: {
    maskDirectorySegments?: string[]
    cutoutDirectorySegments?: string[]
    metadataDirectorySegments?: string[]
  }
}): Promise<{
  page: LayerDemoPage
  basePage: LayerDemoPage
}> {
  const base = await generateLayerDemoBasePage({
    prompt: input.prompt,
    pageId: input.pageId,
    imagePrompt: input.imagePrompt,
    referenceImageUrls: input.referenceImageUrls,
    visionPrompt: input.visionPrompt,
    maxHotspots: input.maxHotspots,
    imageStorage: input.imageStorage,
  })
  const page = await enhanceLayerDemoPage({
    page: base.basePage,
    imageBuffer: base.imageResult.buffer,
    imageMediaType: base.imageResult.mediaType,
    autoLabelStorage: input.autoLabelStorage,
  })
  return {
    basePage: base.basePage,
    page,
  }
}

export function toLayerDemoErrorResponse(error: unknown) {
  if (error instanceof LayerDemoError) {
    return {
      message: error.exposeMessage,
      status: error.status,
    }
  }

  const message = error instanceof Error ? error.message : String(error)
  console.error("[layer-demo] unhandled error:", { message })
  return {
    message: "生成失败，请稍后重试",
    status: 500,
  }
}
