import {
  IthnikError,
  createIthnikImageCompletion,
  extractImageUrls,
  getIthnikImageModel,
  getIthnikImageTimeoutMs,
} from "@/lib/ithnik"
import {
  getFreeImageNativeParams,
  getImageGenerationSize,
  getIthnikImageNativeParams,
  getOpenAi1024ImageNativeParams,
} from "@/src/server/integrations/ai/image-aspect-ratio"
import { buildGeneralImagePrompt } from "@/src/server/integrations/ai/general-image-prompt"
import { buildVocabularyCardImagePrompt } from "@/src/server/integrations/ai/vocab-card-prompt"
import {
  isOpenSourceSingleUserMode,
  readRuntimeEnv,
} from "@/src/server/config/local-app-settings"
import {
  getFileExtension,
  resolveImageAsset,
  type ImageAsset,
} from "@/src/server/integrations/storage/image-asset"
import type {
  CardStyle,
  ExpandedScene,
  GenerateImageAttempt,
  GenerateImageResponse,
  GenerateImagesResponse,
  ImageAspectRatio,
  ImageGenerationUpstream,
  ImageProvider,
} from "@/types/generator"

const PYTN_IMAGE_BASE_URL = "https://image.pytn.blog/v1"
const PYTN_IMAGE_MODEL = "gpt-image-2"
const PYTN_IMAGE_TIMEOUT_MS = 300_000
const PYTN_IMAGE_ATTEMPTS_PER_CANDIDATE = 1
const OPENAI_1024_IMAGE_BASE_URL = "https://1024token.one/v1"
const OPENAI_1024_IMAGE_MODEL = "gpt-image-2"
const OPENAI_1024_IMAGE_TIMEOUT_MS = 300_000
const FLX_IMAGE_BASE_URL = "http://flxapi.cc"
const FLX_IMAGE_MODEL = "gpt-image-2"
const FLX_IMAGE_TIMEOUT_MS = 300_000
const FLX_IMAGE_ATTEMPTS_PER_CANDIDATE = 1
const ITHNIK_LEGACY_NANOBANANA_IMAGE_MODEL = "gemini-3.1-flash-image-preview"
const FREE_FALLBACK_IMAGE_API_URL = "https://justicewonderful.top/api/generate"
const FREE_FALLBACK_IMAGE_API_MODEL = "justicewonderful-generate"
const FREE_FALLBACK_IMAGE_API_TIMEOUT_MS = 300_000
const ITHNIK_IMAGE_PIPELINE_TIMEOUT_MS = 300_000
const IMAGE_PIPELINE_ATTEMPTS_PER_CANDIDATE = 2
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff]
const WEBP_SIGNATURE = "WEBP"

type ImagePipelineInput = {
  prompt: string
  aspectRatio: ImageAspectRatio
  count?: number
  referenceImageUrls?: string[]
}

type ImagePipelineResult = {
  imageUrls: string[]
  requestId: string | null
  model: string
  contentType?: string | null
  upstream: ImageGenerationUpstream
  endpoint?: string
  requestMode?: ImageRequestMode
  referenceImageCount?: number
}

type ImagePipelineCandidate = {
  upstream: ImageGenerationUpstream
  model: string
  endpoint?: string
  supportsMultiImageCount?: boolean
  supportsReferenceImages?: boolean
  attemptsPerCandidate?: number
  run: (input: ImagePipelineInput) => Promise<ImagePipelineResult>
}

type ReferenceImageAsset = ImageAsset & {
  fileName: string
}

type ImageRequestMode = "generation" | "edit" | "chat" | "native"

type ImageMultiNMode = "off" | "probe" | "force"

const MULTI_N_DISABLED_UPSTREAMS = new Set<ImageGenerationUpstream>()

export class ImageGenerationError extends Error {
  status: number
  upstream: ImageGenerationUpstream
  attempts: GenerateImageAttempt[]

  constructor(
    message: string,
    options: {
      upstream: ImageGenerationUpstream
      attempts: GenerateImageAttempt[]
      status?: number
    },
  ) {
    super(message)
    this.name = "ImageGenerationError"
    this.status = options.status ?? 502
    this.upstream = options.upstream
    this.attempts = options.attempts
  }
}

class OpenAiImageApiError extends Error {
  status: number
  requestId: string | null
  contentType: string | null
  endpoint: string
  gatewayLabel: string
  requestMode: ImageRequestMode
  referenceImageCount: number

  constructor(
    message: string,
    options: {
      endpoint: string
      gatewayLabel: string
      requestMode: ImageRequestMode
      referenceImageCount?: number
      status?: number
      requestId?: string | null
      contentType?: string | null
    },
  ) {
    super(message)
    this.name = "OpenAiImageApiError"
    this.status = options.status ?? 500
    this.requestId = options.requestId ?? null
    this.contentType = options.contentType ?? null
    this.endpoint = options.endpoint
    this.gatewayLabel = options.gatewayLabel
    this.requestMode = options.requestMode
    this.referenceImageCount = options.referenceImageCount ?? 0
  }
}

class FreeFallbackImageApiError extends Error {
  status: number
  requestId: string | null
  contentType: string | null
  endpoint: string
  requestMode: ImageRequestMode
  referenceImageCount: number

  constructor(
    message: string,
    options: {
      endpoint: string
      requestMode?: ImageRequestMode
      referenceImageCount?: number
      status?: number
      requestId?: string | null
      contentType?: string | null
    },
  ) {
    super(message)
    this.name = "FreeFallbackImageApiError"
    this.status = options.status ?? 500
    this.requestId = options.requestId ?? null
    this.contentType = options.contentType ?? null
    this.endpoint = options.endpoint
    this.requestMode = options.requestMode ?? "generation"
    this.referenceImageCount = options.referenceImageCount ?? 0
  }
}

function readEnv(...names: string[]) {
  return readRuntimeEnv(...names)
}

function parseTimeoutMs(value: string | null | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function parseBooleanEnv(value: string | null | undefined, fallback: boolean) {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return fallback

  if (["1", "true", "yes", "on", "enabled"].includes(normalized)) {
    return true
  }

  if (["0", "false", "no", "off", "disabled"].includes(normalized)) {
    return false
  }

  return fallback
}

function normalizeImageCount(value: unknown) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 1
  return Math.max(1, Math.min(4, Math.trunc(parsed)))
}

export function getImageMultiNMode(): ImageMultiNMode {
  const value = readEnv("OPENAI_IMAGE_MULTI_N_MODE")?.toLowerCase()
  if (value === "probe" || value === "force") return value
  return "off"
}

function getImageMultiNAllowedUpstreams() {
  const raw = readEnv("OPENAI_IMAGE_MULTI_N_UPSTREAMS")
  if (!raw) return new Set<ImageGenerationUpstream>()

  return new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item): item is ImageGenerationUpstream =>
        isImageGenerationUpstream(item),
      ),
  )
}

function isImageGenerationUpstream(value: string): value is ImageGenerationUpstream {
  return (
    value === "local_openai" ||
    value === "pytn_primary" ||
    value === "pytn_fallback" ||
    value === "flxapi" ||
    value === "openai_1024" ||
    value === "ithnik_openai_legacy" ||
    value === "ithnik_openai" ||
    value === "ithnik_nanobanana_legacy" ||
    value === "ithnik_nanobanana" ||
    value === "justicewonderful"
  )
}

function isMultiNAllowedForUpstream(upstream: ImageGenerationUpstream) {
  return (
    getImageMultiNMode() !== "off" &&
    getImageMultiNAllowedUpstreams().has(upstream) &&
    !MULTI_N_DISABLED_UPSTREAMS.has(upstream)
  )
}

function shouldUseMultiNForUpstream(upstream: ImageGenerationUpstream) {
  return isMultiNAllowedForUpstream(upstream)
}

export function shouldAttemptVocabularyCardMultiImageGeneration() {
  if (isOpenSourceSingleUserMode()) {
    return shouldUseMultiNForUpstream("local_openai")
  }

  return (
    shouldUseMultiNForUpstream("pytn_primary") ||
    shouldUseMultiNForUpstream("pytn_fallback") ||
    shouldUseMultiNForUpstream("openai_1024")
  )
}

export function isVocabularyCardMultiImageForceMode() {
  return getImageMultiNMode() === "force"
}

function disableMultiNForUpstream(
  upstream: ImageGenerationUpstream,
  reason: string,
) {
  if (getImageMultiNMode() !== "probe") return
  if (MULTI_N_DISABLED_UPSTREAMS.has(upstream)) return

  MULTI_N_DISABLED_UPSTREAMS.add(upstream)
  console.warn("[generate] multi-image upstream disabled for this process:", {
    upstream,
    reason,
  })
}

type OpenAiImageGatewayConfig = {
  upstream: Extract<
    ImageGenerationUpstream,
    | "local_openai"
    | "pytn_primary"
    | "pytn_fallback"
    | "flxapi"
    | "openai_1024"
  >
  label: string
  enabledEnvNames?: string[]
  defaultEnabled?: boolean
  apiKeyEnvNames: string[]
  baseUrlEnvNames: string[]
  modelEnvNames: string[]
  timeoutEnvNames: string[]
  defaultBaseUrl: string
  defaultModel: string
  defaultTimeoutMs: number
  supportsMultiImageCount?: boolean
}

function readConfiguredEnv(names: string[], fallback: string) {
  return readEnv(...names) ?? fallback
}

function isOpenAiImageGatewayEnabled(config: OpenAiImageGatewayConfig) {
  return parseBooleanEnv(
    readEnv(...(config.enabledEnvNames ?? [])),
    config.defaultEnabled ?? true,
  )
}

function hasOpenAiImageGatewayApiKey(config: OpenAiImageGatewayConfig) {
  return Boolean(readEnv(...config.apiKeyEnvNames))
}

function isOpenAiImageGatewayConfigured(config: OpenAiImageGatewayConfig) {
  return isOpenAiImageGatewayEnabled(config) && hasOpenAiImageGatewayApiKey(config)
}

function getOpenAiImageGatewayApiKey(
  config: OpenAiImageGatewayConfig,
  endpoint: string,
) {
  const apiKey = readEnv(...config.apiKeyEnvNames)
  if (!apiKey) {
    throw new OpenAiImageApiError(
      `缺少环境变量 ${config.apiKeyEnvNames[0]}`,
      {
        endpoint,
        gatewayLabel: config.label,
        requestMode: endpoint.includes("/images/edits") ? "edit" : "generation",
        status: 500,
      },
    )
  }

  return apiKey
}

function getOpenAiImageGatewayBaseUrl(config: OpenAiImageGatewayConfig) {
  return readConfiguredEnv(config.baseUrlEnvNames, config.defaultBaseUrl).replace(
    /\/+$/,
    "",
  )
}

function getOpenAiImageGatewayModel(config: OpenAiImageGatewayConfig) {
  return readConfiguredEnv(config.modelEnvNames, config.defaultModel)
}

function getOpenAiImageGatewayTimeoutMs(config: OpenAiImageGatewayConfig) {
  return parseTimeoutMs(readEnv(...config.timeoutEnvNames), config.defaultTimeoutMs)
}

function getOpenAiImageGatewayMultiNTimeoutMs(config: OpenAiImageGatewayConfig) {
  return parseTimeoutMs(
    readEnv("OPENAI_IMAGE_MULTI_N_TIMEOUT_MS"),
    getOpenAiImageGatewayTimeoutMs(config),
  )
}

function buildOpenAiImageGenerationsUrl(config: OpenAiImageGatewayConfig) {
  const baseUrl = getOpenAiImageGatewayBaseUrl(config)
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/images/generations`
    : `${baseUrl}/v1/images/generations`
}

function buildOpenAiImageEditsUrl(config: OpenAiImageGatewayConfig) {
  const baseUrl = getOpenAiImageGatewayBaseUrl(config)
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/images/edits`
    : `${baseUrl}/v1/images/edits`
}

const FLX_IMAGE_GATEWAY: OpenAiImageGatewayConfig = {
  upstream: "flxapi",
  label: "FLX API",
  enabledEnvNames: ["FLX_IMAGE_ENABLED"],
  defaultEnabled: true,
  apiKeyEnvNames: ["FLX_IMAGE_API_KEY"],
  baseUrlEnvNames: ["FLX_IMAGE_BASE_URL"],
  modelEnvNames: ["FLX_IMAGE_MODEL"],
  timeoutEnvNames: ["FLX_IMAGE_TIMEOUT_MS"],
  defaultBaseUrl: FLX_IMAGE_BASE_URL,
  defaultModel: FLX_IMAGE_MODEL,
  defaultTimeoutMs: FLX_IMAGE_TIMEOUT_MS,
}

const PYTN_PRIMARY_IMAGE_GATEWAY: OpenAiImageGatewayConfig = {
  upstream: "pytn_primary",
  label: "Pytn Image Primary",
  enabledEnvNames: ["PYTN_IMAGE_ENABLED"],
  defaultEnabled: true,
  apiKeyEnvNames: ["PYTN_IMAGE_PRIMARY_API_KEY"],
  baseUrlEnvNames: ["PYTN_IMAGE_BASE_URL"],
  modelEnvNames: ["PYTN_IMAGE_MODEL"],
  timeoutEnvNames: ["PYTN_IMAGE_TIMEOUT_MS"],
  defaultBaseUrl: PYTN_IMAGE_BASE_URL,
  defaultModel: PYTN_IMAGE_MODEL,
  defaultTimeoutMs: PYTN_IMAGE_TIMEOUT_MS,
  supportsMultiImageCount: true,
}

const PYTN_FALLBACK_IMAGE_GATEWAY: OpenAiImageGatewayConfig = {
  upstream: "pytn_fallback",
  label: "Pytn Image Fallback",
  enabledEnvNames: ["PYTN_IMAGE_ENABLED"],
  defaultEnabled: true,
  apiKeyEnvNames: ["PYTN_IMAGE_FALLBACK_API_KEY"],
  baseUrlEnvNames: ["PYTN_IMAGE_BASE_URL"],
  modelEnvNames: ["PYTN_IMAGE_MODEL"],
  timeoutEnvNames: ["PYTN_IMAGE_TIMEOUT_MS"],
  defaultBaseUrl: PYTN_IMAGE_BASE_URL,
  defaultModel: PYTN_IMAGE_MODEL,
  defaultTimeoutMs: PYTN_IMAGE_TIMEOUT_MS,
  supportsMultiImageCount: true,
}

const OPENAI_1024_IMAGE_GATEWAY: OpenAiImageGatewayConfig = {
  upstream: "openai_1024",
  label: "1024Token",
  apiKeyEnvNames: ["OPENAI_IMAGE_API_KEY", "GPT_IMAGE_API_KEY"],
  baseUrlEnvNames: ["OPENAI_IMAGE_BASE_URL", "GPT_IMAGE_BASE_URL"],
  modelEnvNames: ["OPENAI_IMAGE_MODEL", "GPT_IMAGE_MODEL"],
  timeoutEnvNames: ["OPENAI_IMAGE_TIMEOUT_MS", "GPT_IMAGE_TIMEOUT_MS"],
  defaultBaseUrl: OPENAI_1024_IMAGE_BASE_URL,
  defaultModel: OPENAI_1024_IMAGE_MODEL,
  defaultTimeoutMs: OPENAI_1024_IMAGE_TIMEOUT_MS,
  supportsMultiImageCount: true,
}

const LOCAL_OPENAI_IMAGE_GATEWAY: OpenAiImageGatewayConfig = {
  upstream: "local_openai",
  label: "本地配置模型",
  apiKeyEnvNames: ["LOCAL_OPENAI_IMAGE_API_KEY"],
  baseUrlEnvNames: ["LOCAL_OPENAI_IMAGE_BASE_URL"],
  modelEnvNames: ["LOCAL_OPENAI_IMAGE_MODEL"],
  timeoutEnvNames: ["LOCAL_OPENAI_IMAGE_TIMEOUT_MS", "OPENAI_IMAGE_TIMEOUT_MS"],
  defaultBaseUrl: "http://localhost:9999/v1",
  defaultModel: "gpt-image-2",
  defaultTimeoutMs: OPENAI_1024_IMAGE_TIMEOUT_MS,
  supportsMultiImageCount: true,
}

function getFreeFallbackImageApiUrl() {
  return (
    readRuntimeEnv("PRIMARY_IMAGE_API_URL") || FREE_FALLBACK_IMAGE_API_URL
  ).replace(/\/+$/, "")
}

function getFreeFallbackImageApiModel() {
  return (
    readRuntimeEnv("PRIMARY_IMAGE_API_MODEL") ||
    FREE_FALLBACK_IMAGE_API_MODEL
  )
}

function getFreeFallbackImageApiTimeoutMs() {
  return parseTimeoutMs(
    readRuntimeEnv("PRIMARY_IMAGE_API_TIMEOUT_MS"),
    FREE_FALLBACK_IMAGE_API_TIMEOUT_MS,
  )
}

function detectImageMediaType(contentType: string | null, buffer: Buffer) {
  const normalized = contentType?.split(";")[0]?.trim().toLowerCase() ?? null
  if (normalized?.startsWith("image/")) {
    return normalized
  }

  const isPng = PNG_SIGNATURE.every((value, index) => buffer[index] === value)
  if (isPng) return "image/png"

  const isJpeg = JPEG_SIGNATURE.every((value, index) => buffer[index] === value)
  if (isJpeg) return "image/jpeg"

  if (buffer.subarray(8, 12).toString("ascii") === WEBP_SIGNATURE) {
    return "image/webp"
  }

  const textPreview = buffer.subarray(0, 256).toString("utf8").trim()
  if (textPreview.startsWith("<svg")) {
    return "image/svg+xml"
  }

  return null
}

function extractFreeFallbackErrorMessage(buffer: Buffer, fallback: string) {
  const text = buffer.toString("utf8").trim()
  if (!text) {
    return fallback
  }

  try {
    const parsed = JSON.parse(text) as
      | { message?: string; error?: string | { message?: string } }
      | null

    if (typeof parsed?.error === "string" && parsed.error.trim()) {
      return parsed.error.trim()
    }

    if (
      parsed?.error &&
      typeof parsed.error === "object" &&
      typeof parsed.error.message === "string" &&
      parsed.error.message.trim()
    ) {
      return parsed.error.message.trim()
    }

    if (typeof parsed?.message === "string" && parsed.message.trim()) {
      return parsed.message.trim()
    }
  } catch {
    return text
  }

  return text
}

function tryParseJson(text: string) {
  if (!text) return null

  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function extractJsonErrorMessage(data: unknown) {
  if (!data || typeof data !== "object") return null

  const record = data as Record<string, unknown>
  const error = record.error

  if (typeof error === "string" && error.trim()) {
    return error.trim()
  }

  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message
    if (typeof message === "string" && message.trim()) {
      return message.trim()
    }
  }

  const message = record.message
  return typeof message === "string" && message.trim() ? message.trim() : null
}

function getResponseRequestId(response: Response) {
  return (
    response.headers.get("x-request-id") ??
    response.headers.get("x-oneapi-request-id")
  )
}

function getReferenceImageUrls(referenceImageUrls?: string[]) {
  const urls = (referenceImageUrls ?? [])
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, 4)

  return urls
}

function getReferenceImageCount(referenceImageUrls?: string[]) {
  return getReferenceImageUrls(referenceImageUrls).length
}

async function resolveReferenceImages(
  referenceImageUrls?: string[],
): Promise<ReferenceImageAsset[]> {
  const urls = getReferenceImageUrls(referenceImageUrls)

  if (!urls.length) return []

  return Promise.all(
    urls.map(async (url, index) => {
      const asset = await resolveImageAsset(url)
      const mediaType =
        asset.mediaType.split(";")[0]?.trim().toLowerCase() || "image/png"
      return {
        buffer: asset.buffer,
        mediaType,
        fileName: `reference-${index + 1}.${getFileExtension(mediaType)}`,
      }
    }),
  )
}

async function generateImageWithOpenAiGateway(
  config: OpenAiImageGatewayConfig,
  {
    prompt,
    aspectRatio,
    count,
    referenceImageUrls,
  }: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  const model = getOpenAiImageGatewayModel(config)
  const requestedCount = normalizeImageCount(count)
  const requestMultiN =
    config.supportsMultiImageCount === true &&
    requestedCount > 1 &&
    shouldUseMultiNForUpstream(config.upstream)
  const referenceImages = await resolveReferenceImages(referenceImageUrls)
  const requestMode: ImageRequestMode = referenceImages.length
    ? "edit"
    : "generation"
  const endpoint =
    requestMode === "edit"
      ? buildOpenAiImageEditsUrl(config)
      : buildOpenAiImageGenerationsUrl(config)
  const apiKey = getOpenAiImageGatewayApiKey(config, endpoint)
  const timeoutMs = requestMultiN
    ? getOpenAiImageGatewayMultiNTimeoutMs(config)
    : getOpenAiImageGatewayTimeoutMs(config)

  const request =
    requestMode === "edit"
      ? (() => {
          const formData = new FormData()
          const nativeParams = getOpenAi1024ImageNativeParams(aspectRatio)
          formData.append("model", model)
          formData.append("prompt", prompt)
          formData.append("size", nativeParams.size)
          if (requestMultiN) {
            formData.append("n", String(requestedCount))
          }
          for (const referenceImage of referenceImages) {
            formData.append(
              "image",
              new Blob([new Uint8Array(referenceImage.buffer)], {
                type: referenceImage.mediaType,
              }),
              referenceImage.fileName,
            )
          }

          return {
            headers: {
              Authorization: `Bearer ${apiKey}`,
            },
            body: formData,
          }
        })()
      : {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            prompt,
            ...getOpenAi1024ImageNativeParams(aspectRatio),
            ...(requestMultiN ? { n: requestedCount } : {}),
          }),
        }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: request.headers,
    body: request.body,
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new OpenAiImageApiError(`${config.label} 图片接口响应超时`, {
        endpoint,
        gatewayLabel: config.label,
        requestMode,
        referenceImageCount: referenceImages.length,
        status: 504,
      })
    }

    throw error
  })

  const requestId = getResponseRequestId(response)
  const contentType = response.headers.get("content-type")
  const rawText = await response.text()
  const parsed = tryParseJson(rawText)

  if (!response.ok) {
    throw new OpenAiImageApiError(
      extractJsonErrorMessage(parsed) ?? response.statusText,
      {
        endpoint,
        gatewayLabel: config.label,
        requestMode,
        referenceImageCount: referenceImages.length,
        status: response.status,
        requestId,
        contentType,
      },
    )
  }

  const imageUrls = extractImageUrls(parsed)
  if (!imageUrls.length) {
    if (requestMultiN) {
      disableMultiNForUpstream(
        config.upstream,
        `requested ${requestedCount}, returned 0`,
      )
    }

    throw new OpenAiImageApiError(
      `${config.label} 图片接口已响应，但没有返回图片`,
      {
        endpoint,
        gatewayLabel: config.label,
        requestMode,
        referenceImageCount: referenceImages.length,
        status: 502,
        requestId,
        contentType,
      },
    )
  }

  if (requestMultiN && imageUrls.length < requestedCount) {
    disableMultiNForUpstream(
      config.upstream,
      `requested ${requestedCount}, returned ${imageUrls.length}`,
    )
  }

  return {
    imageUrls,
    requestId,
    model,
    contentType,
    upstream: config.upstream,
    endpoint,
    requestMode,
    referenceImageCount: referenceImages.length,
  }
}

async function generateImageWithFlxApi(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithOpenAiGateway(FLX_IMAGE_GATEWAY, input)
}

async function generateImageWithPytnPrimary(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithOpenAiGateway(PYTN_PRIMARY_IMAGE_GATEWAY, input)
}

async function generateImageWithPytnFallback(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithOpenAiGateway(PYTN_FALLBACK_IMAGE_GATEWAY, input)
}

async function generateImageWithOpenAi1024(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithOpenAiGateway(OPENAI_1024_IMAGE_GATEWAY, input)
}

async function generateImageWithIthnikProvider(input: {
  prompt: string
  provider: ImageProvider
  upstream: Extract<
    ImageGenerationUpstream,
    | "ithnik_openai_legacy"
    | "ithnik_openai"
    | "ithnik_nanobanana_legacy"
    | "ithnik_nanobanana"
  >
  aspectRatio: ImageAspectRatio
  referenceImageUrls?: string[]
  model: string
  endpointMode?: "chat" | "native"
  apiKeyEnvNames: string[]
}) {
  const referenceImages = await resolveReferenceImages(input.referenceImageUrls)
  const referenceImageBase64 = referenceImages.map((image) =>
    image.buffer.toString("base64"),
  )
  const requestMode: ImageRequestMode = input.endpointMode === "native"
    ? "native"
    : "chat"
  const { data, requestId } = await createIthnikImageCompletion({
    provider: input.provider,
    prompt: input.prompt,
    aspectRatio: input.aspectRatio,
    model: input.model,
    endpointMode: input.endpointMode,
    apiKeyEnvNames: input.apiKeyEnvNames,
    referenceImageUrls: input.referenceImageUrls,
    extraBody: {
      ...getIthnikImageNativeParams(input.aspectRatio),
      ...(referenceImageBase64.length
        ? {
            image:
              referenceImageBase64.length === 1
                ? referenceImageBase64[0]
                : referenceImageBase64,
          }
        : {}),
    },
    timeoutMs: Math.max(getIthnikImageTimeoutMs(), ITHNIK_IMAGE_PIPELINE_TIMEOUT_MS),
  })

  const imageUrls = extractImageUrls(data)
  if (!imageUrls.length) {
    throw new IthnikError("模型已响应，但没有返回图片链接", {
      status: 502,
      requestId,
      details: data,
    })
  }

  return {
    imageUrls,
    requestId,
    model: input.model,
    upstream: input.upstream,
    requestMode,
    referenceImageCount: referenceImages.length,
  }
}

function getIthnikLegacyOpenAiImageModel() {
  return (
    readEnv("ITHNIK_LEGACY_OPENAI_IMAGE_MODEL", "ITHNIK_OPENAI_IMAGE_MODEL") ??
    "gpt-image-2"
  )
}

function getIthnikDedicatedOpenAiImageModel() {
  return (
    readEnv("ITHNIK_DEDICATED_OPENAI_IMAGE_MODEL", "ITHNIK_OPENAI_IMAGE_MODEL") ??
    "gpt-image-2"
  )
}

function getIthnikLegacyNanobananaImageModel() {
  return (
    readEnv("ITHNIK_LEGACY_NANOBANANA_IMAGE_MODEL", "ITHNIK_NANOBANANA_IMAGE_MODEL") ??
    ITHNIK_LEGACY_NANOBANANA_IMAGE_MODEL
  )
}

function getIthnikDedicatedNanobananaImageModel() {
  return (
    readEnv(
      "ITHNIK_DEDICATED_NANOBANANA_IMAGE_MODEL",
      "ITHNIK_NANOBANANA_IMAGE_MODEL",
      "ITHNIK_GEMINI_IMAGE_MODEL",
    ) ?? getIthnikImageModel("gemini")
  )
}

async function generateImageWithIthnikLegacyOpenAi(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "openai",
    upstream: "ithnik_openai_legacy",
    model: getIthnikLegacyOpenAiImageModel(),
    endpointMode: "chat",
    apiKeyEnvNames: ["ITHNIK_API_KEY"],
  })
}

async function generateImageWithIthnikDedicatedOpenAi(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "openai",
    upstream: "ithnik_openai",
    model: getIthnikDedicatedOpenAiImageModel(),
    endpointMode: "chat",
    apiKeyEnvNames: ["ITHNIK_OPENAI_IMAGE_API_KEY"],
  })
}

async function generateImageWithIthnikLegacyNanobanana(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "gemini",
    upstream: "ithnik_nanobanana_legacy",
    model: getIthnikLegacyNanobananaImageModel(),
    endpointMode: "chat",
    apiKeyEnvNames: ["ITHNIK_API_KEY"],
  })
}

async function generateImageWithIthnikDedicatedNanobanana(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "gemini",
    upstream: "ithnik_nanobanana",
    model: getIthnikDedicatedNanobananaImageModel(),
    endpointMode: "chat",
    apiKeyEnvNames: ["ITHNIK_GEMINI_IMAGE_API_KEY"],
  })
}

async function generateImageWithFreeFallbackApi({
  prompt,
  aspectRatio,
  referenceImageUrls,
}: ImagePipelineInput): Promise<ImagePipelineResult> {
  const endpoint = getFreeFallbackImageApiUrl()
  const model = getFreeFallbackImageApiModel()
  const referenceImageCount = getReferenceImageCount(referenceImageUrls)
  if (referenceImageCount > 0) {
    throw new FreeFallbackImageApiError("当前线路不支持参考图", {
      endpoint,
      referenceImageCount,
      status: 400,
    })
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt,
      ...getFreeImageNativeParams(aspectRatio),
    }),
    signal: AbortSignal.timeout(getFreeFallbackImageApiTimeoutMs()),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new FreeFallbackImageApiError("免费兜底接口响应超时", {
        endpoint,
        requestMode: "generation",
        status: 504,
      })
    }

    throw error
  })

  const requestId = getResponseRequestId(response)
  const contentType = response.headers.get("content-type")
  const buffer = Buffer.from(await response.arrayBuffer())

  if (!response.ok) {
    throw new FreeFallbackImageApiError(
      extractFreeFallbackErrorMessage(
        buffer,
        `免费兜底接口请求失败 (${response.status})`,
      ),
      {
        endpoint,
        requestMode: "generation",
        status: response.status,
        requestId,
        contentType,
      },
    )
  }

  const mediaType = detectImageMediaType(contentType, buffer)
  if (!mediaType) {
    throw new FreeFallbackImageApiError(
      "免费兜底接口已响应，但返回的不是图片内容",
      {
        endpoint,
        requestMode: "generation",
        status: 502,
        requestId,
        contentType,
      },
    )
  }

  return {
    imageUrls: [`data:${mediaType};base64,${buffer.toString("base64")}`],
    requestId,
    model,
    contentType: mediaType,
    upstream: "justicewonderful",
    endpoint,
    requestMode: "generation",
    referenceImageCount: 0,
  }
}

function getPipelineCandidates(): ImagePipelineCandidate[] {
  const candidates: ImagePipelineCandidate[] = []

  if (isOpenSourceSingleUserMode()) {
    return [
      {
        upstream: "local_openai",
        model: getOpenAiImageGatewayModel(LOCAL_OPENAI_IMAGE_GATEWAY),
        endpoint: buildOpenAiImageGenerationsUrl(LOCAL_OPENAI_IMAGE_GATEWAY),
        supportsMultiImageCount: true,
        supportsReferenceImages: true,
        run: (input) =>
          generateImageWithOpenAiGateway(LOCAL_OPENAI_IMAGE_GATEWAY, input),
      },
    ]
  }

  const hasDedicatedPytnGateway =
    isOpenAiImageGatewayConfigured(PYTN_PRIMARY_IMAGE_GATEWAY) ||
    isOpenAiImageGatewayConfigured(PYTN_FALLBACK_IMAGE_GATEWAY)

  if (isOpenAiImageGatewayConfigured(PYTN_PRIMARY_IMAGE_GATEWAY)) {
    candidates.push({
      upstream: "pytn_primary",
      model: getOpenAiImageGatewayModel(PYTN_PRIMARY_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(PYTN_PRIMARY_IMAGE_GATEWAY),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      attemptsPerCandidate: PYTN_IMAGE_ATTEMPTS_PER_CANDIDATE,
      run: generateImageWithPytnPrimary,
    })
  }

  if (isOpenAiImageGatewayConfigured(PYTN_FALLBACK_IMAGE_GATEWAY)) {
    candidates.push({
      upstream: "pytn_fallback",
      model: getOpenAiImageGatewayModel(PYTN_FALLBACK_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(PYTN_FALLBACK_IMAGE_GATEWAY),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      attemptsPerCandidate: PYTN_IMAGE_ATTEMPTS_PER_CANDIDATE,
      run: generateImageWithPytnFallback,
    })
  }

  if (!hasDedicatedPytnGateway && isOpenAiImageGatewayEnabled(FLX_IMAGE_GATEWAY)) {
    candidates.push({
      upstream: "flxapi",
      model: getOpenAiImageGatewayModel(FLX_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(FLX_IMAGE_GATEWAY),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      attemptsPerCandidate: FLX_IMAGE_ATTEMPTS_PER_CANDIDATE,
      run: generateImageWithFlxApi,
    })
  }

  if (!hasDedicatedPytnGateway) {
    candidates.push({
      upstream: "openai_1024",
      model: getOpenAiImageGatewayModel(OPENAI_1024_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(OPENAI_1024_IMAGE_GATEWAY),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      run: generateImageWithOpenAi1024,
    })
  }

  candidates.push(
    {
      upstream: "ithnik_openai_legacy",
      model: getIthnikLegacyOpenAiImageModel(),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      run: generateImageWithIthnikLegacyOpenAi,
    },
    {
      upstream: "ithnik_openai",
      model: getIthnikDedicatedOpenAiImageModel(),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      run: generateImageWithIthnikDedicatedOpenAi,
    },
    {
      upstream: "ithnik_nanobanana_legacy",
      model: getIthnikLegacyNanobananaImageModel(),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      run: generateImageWithIthnikLegacyNanobanana,
    },
    {
      upstream: "ithnik_nanobanana",
      model: getIthnikDedicatedNanobananaImageModel(),
      supportsMultiImageCount: true,
      supportsReferenceImages: true,
      run: generateImageWithIthnikDedicatedNanobanana,
    },
    {
      upstream: "justicewonderful",
      model: getFreeFallbackImageApiModel(),
      endpoint: getFreeFallbackImageApiUrl(),
      run: generateImageWithFreeFallbackApi,
    },
  )

  return candidates
}

function toFailedAttempt(
  error: unknown,
  candidate: ImagePipelineCandidate,
  durationMs: number,
  attempt: number,
  referenceImageCount: number,
): GenerateImageAttempt {
  if (error instanceof OpenAiImageApiError) {
    return {
      upstream: candidate.upstream,
      attempt,
      ok: false,
      model: candidate.model,
      requestId: error.requestId,
      status: error.status,
      contentType: error.contentType,
      error: error.message,
      durationMs,
      endpoint: error.endpoint,
      requestMode: error.requestMode,
      referenceImageCount: error.referenceImageCount,
    }
  }

  if (error instanceof FreeFallbackImageApiError) {
    return {
      upstream: candidate.upstream,
      attempt,
      ok: false,
      model: candidate.model,
      requestId: error.requestId,
      status: error.status,
      contentType: error.contentType,
      error: error.message,
      durationMs,
      endpoint: error.endpoint,
      requestMode: error.requestMode,
      referenceImageCount: error.referenceImageCount,
    }
  }

  if (error instanceof IthnikError) {
    return {
      upstream: candidate.upstream,
      attempt,
      ok: false,
      model: candidate.model,
      requestId: error.requestId,
      status: error.status,
      error: error.message,
      durationMs,
      endpoint: candidate.endpoint,
      requestMode: referenceImageCount > 0 ? "chat" : undefined,
      referenceImageCount,
    }
  }

  return {
    upstream: candidate.upstream,
    attempt,
    ok: false,
    model: candidate.model,
    error: error instanceof Error ? error.message : "图片生成线路调用失败",
    durationMs,
    endpoint: candidate.endpoint,
    referenceImageCount,
  }
}

function getAttemptStatus(attempt: GenerateImageAttempt) {
  return typeof attempt.status === "number" ? attempt.status : 502
}

function shouldRunCandidateForRequestedCount(
  candidate: ImagePipelineCandidate,
  requestedCount: number,
) {
  if (requestedCount <= 1) return true

  return (
    candidate.supportsMultiImageCount === true &&
    shouldUseMultiNForUpstream(candidate.upstream)
  )
}

export async function generateVocabularyCardImage(input: {
  scene: ExpandedScene
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
}): Promise<GenerateImageResponse> {
  const result = await generateVocabularyCardImages({
    ...input,
    count: 1,
  })
  const firstImage = result.images[0]
  if (!firstImage) {
    throw new ImageGenerationError("生成失败", {
      upstream: result.upstream ?? "justicewonderful",
      attempts: result.attempts ?? [],
      status: 502,
    })
  }

  return {
    imageUrl: firstImage.imageUrl,
    requestId: result.requestId,
    provider: result.provider,
    model: result.model,
    prompt: result.prompt,
    aspectRatio: result.aspectRatio,
    requestedSize: result.requestedSize,
    warning: result.warning,
    upstream: result.upstream,
    attempts: result.attempts,
  }
}

async function generateImagesFromFinalPrompt(input: {
  prompt: string
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  count?: number
  referenceImageUrls?: string[]
}): Promise<GenerateImagesResponse> {
  const attempts: GenerateImageAttempt[] = []
  const requestedSize = getImageGenerationSize(input.aspectRatio)
  const requestedCount = normalizeImageCount(input.count)
  const referenceImageCount = getReferenceImageCount(input.referenceImageUrls)
  let lastErrorStatus = 502

  const candidates = getPipelineCandidates()
    .filter((candidate) =>
      shouldRunCandidateForRequestedCount(candidate, requestedCount),
    )
    .filter(
      (candidate) =>
        referenceImageCount === 0 || candidate.supportsReferenceImages === true,
    )

  for (const candidate of candidates) {
    const attemptsPerCandidate =
      candidate.attemptsPerCandidate ?? IMAGE_PIPELINE_ATTEMPTS_PER_CANDIDATE

    for (
      let attemptNumber = 1;
      attemptNumber <= attemptsPerCandidate;
      attemptNumber += 1
    ) {
      const startedAt = Date.now()

      try {
        const result = await candidate.run({
          prompt: input.prompt,
          aspectRatio: input.aspectRatio,
          count: requestedCount,
          referenceImageUrls: input.referenceImageUrls,
        })
        const durationMs = Date.now() - startedAt
        const returnedCount = result.imageUrls.length
        const fallbackUsed = attempts.some(
          (attempt) => !attempt.ok && attempt.upstream !== result.upstream,
        )

        attempts.push({
          upstream: result.upstream,
          attempt: attemptNumber,
          ok: true,
          model: result.model,
          requestId: result.requestId,
          contentType: result.contentType,
          durationMs,
          endpoint: result.endpoint ?? candidate.endpoint,
          requestedCount,
          returnedCount,
          requestMode: result.requestMode,
          referenceImageCount: result.referenceImageCount ?? referenceImageCount,
        })

        console.info("[generate] image pipeline attempt completed:", {
          upstream: result.upstream,
          model: result.model,
          requestId: result.requestId,
          attempt: attemptNumber,
          multiImageRequest: requestedCount > 1,
          requestedCount,
          returnedCount,
          requestMode: result.requestMode,
          referenceImageCount: result.referenceImageCount ?? referenceImageCount,
          fallbackUsed,
          durationMs,
        })

        return {
          images: result.imageUrls.map((imageUrl, index) => ({
            imageUrl,
            upstreamImageIndex: index + 1,
          })),
          requestId: result.requestId,
          provider: input.provider,
          model: result.model,
          prompt: input.prompt,
          aspectRatio: input.aspectRatio,
          requestedSize,
          requestedCount,
          returnedCount,
          warning: fallbackUsed
            ? "已自动切换备用生成线路"
            : returnedCount < requestedCount
              ? "上游返回图片数量不足，后续将自动补齐候选图"
              : null,
          upstream: result.upstream,
          attempts,
        }
      } catch (error) {
        const failedAttempt = toFailedAttempt(
          error,
          candidate,
          Date.now() - startedAt,
          attemptNumber,
          referenceImageCount,
        )
        failedAttempt.requestedCount = requestedCount
        failedAttempt.returnedCount = 0
        failedAttempt.referenceImageCount = referenceImageCount
        attempts.push(failedAttempt)
        lastErrorStatus = getAttemptStatus(failedAttempt)

        console.warn("[generate] image pipeline attempt failed:", {
          upstream: failedAttempt.upstream,
          model: failedAttempt.model,
          attempt: failedAttempt.attempt,
          status: failedAttempt.status,
          requestId: failedAttempt.requestId,
          multiImageRequest: requestedCount > 1,
          referenceImageCount: input.referenceImageUrls?.length ?? 0,
          willRetry: attemptNumber < attemptsPerCandidate,
          durationMs: failedAttempt.durationMs,
          message: failedAttempt.error,
        })
      }
    }
  }

  const lastAttempt = attempts[attempts.length - 1]

  throw new ImageGenerationError("生成失败", {
    upstream: lastAttempt?.upstream ?? "openai_1024",
    attempts,
    status: lastErrorStatus,
  })
}

export async function generateGeneralImage(input: {
  prompt: string
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  stylePreset?: string | null
  referenceImageUrls?: string[]
}): Promise<GenerateImageResponse> {
  const result = await generateGeneralImages({
    ...input,
    count: 1,
  })
  const firstImage = result.images[0]
  if (!firstImage) {
    throw new ImageGenerationError("生成失败", {
      upstream: result.upstream ?? "justicewonderful",
      attempts: result.attempts ?? [],
      status: 502,
    })
  }

  return {
    imageUrl: firstImage.imageUrl,
    requestId: result.requestId,
    provider: result.provider,
    model: result.model,
    prompt: result.prompt,
    aspectRatio: result.aspectRatio,
    requestedSize: result.requestedSize,
    warning: result.warning,
    upstream: result.upstream,
    attempts: result.attempts,
  }
}

export async function generateGeneralImages(input: {
  prompt: string
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  stylePreset?: string | null
  count?: number
  referenceImageUrls?: string[]
}): Promise<GenerateImagesResponse> {
  const prompt = buildGeneralImagePrompt({
    prompt: input.prompt,
    aspectRatio: input.aspectRatio,
    stylePreset: input.stylePreset,
  })

  return generateImagesFromFinalPrompt({
    prompt,
    provider: input.provider,
    aspectRatio: input.aspectRatio,
    count: input.count,
    referenceImageUrls: input.referenceImageUrls,
  })
}

export async function generateVocabularyCardImages(input: {
  scene: ExpandedScene
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  count?: number
}): Promise<GenerateImagesResponse> {
  const prompt = buildVocabularyCardImagePrompt(
    input.scene,
    input.style,
    input.aspectRatio,
  )
  return generateImagesFromFinalPrompt({
    prompt,
    provider: input.provider,
    aspectRatio: input.aspectRatio,
    count: input.count,
  })
}
