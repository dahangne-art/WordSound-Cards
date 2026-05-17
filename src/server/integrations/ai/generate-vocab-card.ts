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
import { buildVocabularyCardImagePrompt } from "@/src/server/integrations/ai/vocab-card-prompt"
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
}

type ImagePipelineResult = {
  imageUrls: string[]
  requestId: string | null
  model: string
  contentType?: string | null
  upstream: ImageGenerationUpstream
  endpoint?: string
}

type ImagePipelineCandidate = {
  upstream: ImageGenerationUpstream
  model: string
  endpoint?: string
  supportsMultiImageCount?: boolean
  attemptsPerCandidate?: number
  run: (input: ImagePipelineInput) => Promise<ImagePipelineResult>
}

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

  constructor(
    message: string,
    options: {
      endpoint: string
      gatewayLabel: string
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
  }
}

class FreeFallbackImageApiError extends Error {
  status: number
  requestId: string | null
  contentType: string | null
  endpoint: string

  constructor(
    message: string,
    options: {
      endpoint: string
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
  }
}

function readEnv(...names: string[]) {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }

  return null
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

export function shouldAttemptVocabularyCardMultiImageGeneration() {
  return isMultiNAllowedForUpstream("openai_1024")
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
  upstream: Extract<ImageGenerationUpstream, "flxapi" | "openai_1024">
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

function getFreeFallbackImageApiUrl() {
  return (
    process.env.PRIMARY_IMAGE_API_URL?.trim() || FREE_FALLBACK_IMAGE_API_URL
  ).replace(/\/+$/, "")
}

function getFreeFallbackImageApiModel() {
  return (
    process.env.PRIMARY_IMAGE_API_MODEL?.trim() ||
    FREE_FALLBACK_IMAGE_API_MODEL
  )
}

function getFreeFallbackImageApiTimeoutMs() {
  return parseTimeoutMs(
    process.env.PRIMARY_IMAGE_API_TIMEOUT_MS,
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

async function generateImageWithOpenAiGateway(
  config: OpenAiImageGatewayConfig,
  {
    prompt,
    aspectRatio,
    count,
  }: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  const endpoint = buildOpenAiImageGenerationsUrl(config)
  const apiKey = getOpenAiImageGatewayApiKey(config, endpoint)
  const model = getOpenAiImageGatewayModel(config)
  const requestedCount = normalizeImageCount(count)
  const requestMultiN =
    config.supportsMultiImageCount === true &&
    requestedCount > 1 &&
    isMultiNAllowedForUpstream(config.upstream)

  const response = await fetch(endpoint, {
    method: "POST",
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
    signal: AbortSignal.timeout(
      requestMultiN
        ? getOpenAiImageGatewayMultiNTimeoutMs(config)
        : getOpenAiImageGatewayTimeoutMs(config),
    ),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new OpenAiImageApiError(`${config.label} 图片接口响应超时`, {
        endpoint,
        gatewayLabel: config.label,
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
  }
}

async function generateImageWithFlxApi(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithOpenAiGateway(FLX_IMAGE_GATEWAY, input)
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
  model: string
  endpointMode?: "chat" | "native"
  apiKeyEnvNames: string[]
}) {
  const { data, requestId } = await createIthnikImageCompletion({
    provider: input.provider,
    prompt: input.prompt,
    aspectRatio: input.aspectRatio,
    model: input.model,
    endpointMode: input.endpointMode,
    apiKeyEnvNames: input.apiKeyEnvNames,
    extraBody: getIthnikImageNativeParams(input.aspectRatio),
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
}: ImagePipelineInput): Promise<ImagePipelineResult> {
  const endpoint = getFreeFallbackImageApiUrl()
  const model = getFreeFallbackImageApiModel()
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
  }
}

function getPipelineCandidates(): ImagePipelineCandidate[] {
  const candidates: ImagePipelineCandidate[] = []

  if (isOpenAiImageGatewayEnabled(FLX_IMAGE_GATEWAY)) {
    candidates.push({
      upstream: "flxapi",
      model: getOpenAiImageGatewayModel(FLX_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(FLX_IMAGE_GATEWAY),
      attemptsPerCandidate: FLX_IMAGE_ATTEMPTS_PER_CANDIDATE,
      run: generateImageWithFlxApi,
    })
  }

  candidates.push(
    {
      upstream: "openai_1024",
      model: getOpenAiImageGatewayModel(OPENAI_1024_IMAGE_GATEWAY),
      endpoint: buildOpenAiImageGenerationsUrl(OPENAI_1024_IMAGE_GATEWAY),
      supportsMultiImageCount: true,
      run: generateImageWithOpenAi1024,
    },
    {
      upstream: "ithnik_openai_legacy",
      model: getIthnikLegacyOpenAiImageModel(),
      run: generateImageWithIthnikLegacyOpenAi,
    },
    {
      upstream: "ithnik_openai",
      model: getIthnikDedicatedOpenAiImageModel(),
      run: generateImageWithIthnikDedicatedOpenAi,
    },
    {
      upstream: "ithnik_nanobanana_legacy",
      model: getIthnikLegacyNanobananaImageModel(),
      run: generateImageWithIthnikLegacyNanobanana,
    },
    {
      upstream: "ithnik_nanobanana",
      model: getIthnikDedicatedNanobananaImageModel(),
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
    isMultiNAllowedForUpstream(candidate.upstream)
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
  const attempts: GenerateImageAttempt[] = []
  const requestedSize = getImageGenerationSize(input.aspectRatio)
  const requestedCount = normalizeImageCount(input.count)
  let lastErrorStatus = 502

  const candidates = getPipelineCandidates().filter((candidate) =>
    shouldRunCandidateForRequestedCount(candidate, requestedCount),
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
          prompt,
          aspectRatio: input.aspectRatio,
          count: requestedCount,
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
        })

        console.info("[generate] image pipeline attempt completed:", {
          upstream: result.upstream,
          model: result.model,
          requestId: result.requestId,
          attempt: attemptNumber,
          multiImageRequest: requestedCount > 1,
          requestedCount,
          returnedCount,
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
          prompt,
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
        )
        failedAttempt.requestedCount = requestedCount
        failedAttempt.returnedCount = 0
        attempts.push(failedAttempt)
        lastErrorStatus = getAttemptStatus(failedAttempt)

        console.warn("[generate] image pipeline attempt failed:", {
          upstream: failedAttempt.upstream,
          model: failedAttempt.model,
          attempt: failedAttempt.attempt,
          status: failedAttempt.status,
          requestId: failedAttempt.requestId,
          multiImageRequest: requestedCount > 1,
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
