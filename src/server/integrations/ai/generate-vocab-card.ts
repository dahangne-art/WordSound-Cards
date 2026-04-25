import {
  IthnikError,
  createIthnikImageCompletion,
  extractImageUrl,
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
  ImageAspectRatio,
  ImageGenerationUpstream,
  ImageProvider,
} from "@/types/generator"

const OPENAI_1024_IMAGE_BASE_URL = "https://1024token.one/v1"
const OPENAI_1024_IMAGE_MODEL = "gpt-image-2"
const OPENAI_1024_IMAGE_TIMEOUT_MS = 300_000
const FREE_FALLBACK_IMAGE_API_URL = "https://justicewonderful.top/api/generate"
const FREE_FALLBACK_IMAGE_API_MODEL = "justicewonderful-generate"
const FREE_FALLBACK_IMAGE_API_TIMEOUT_MS = 300_000
const ITHNIK_IMAGE_PIPELINE_TIMEOUT_MS = 300_000
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff]
const WEBP_SIGNATURE = "WEBP"

type ImagePipelineInput = {
  prompt: string
  aspectRatio: ImageAspectRatio
}

type ImagePipelineResult = {
  imageUrl: string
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
  run: (input: ImagePipelineInput) => Promise<ImagePipelineResult>
}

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

class OpenAi1024ImageApiError extends Error {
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
    this.name = "OpenAi1024ImageApiError"
    this.status = options.status ?? 500
    this.requestId = options.requestId ?? null
    this.contentType = options.contentType ?? null
    this.endpoint = options.endpoint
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

function getOpenAi1024ApiKey(endpoint: string) {
  const apiKey = readEnv("OPENAI_IMAGE_API_KEY", "GPT_IMAGE_API_KEY")
  if (!apiKey) {
    throw new OpenAi1024ImageApiError(
      "缺少环境变量 OPENAI_IMAGE_API_KEY",
      {
        endpoint,
        status: 500,
      },
    )
  }

  return apiKey
}

function getOpenAi1024BaseUrl() {
  return (
    readEnv("OPENAI_IMAGE_BASE_URL", "GPT_IMAGE_BASE_URL") ??
    OPENAI_1024_IMAGE_BASE_URL
  ).replace(/\/+$/, "")
}

function getOpenAi1024ImageModel() {
  return (
    readEnv("OPENAI_IMAGE_MODEL", "GPT_IMAGE_MODEL") ??
    OPENAI_1024_IMAGE_MODEL
  )
}

function getOpenAi1024TimeoutMs() {
  return parseTimeoutMs(
    readEnv("OPENAI_IMAGE_TIMEOUT_MS", "GPT_IMAGE_TIMEOUT_MS"),
    OPENAI_1024_IMAGE_TIMEOUT_MS,
  )
}

function buildOpenAi1024ImageGenerationsUrl() {
  const baseUrl = getOpenAi1024BaseUrl()
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/images/generations`
    : `${baseUrl}/v1/images/generations`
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

async function generateImageWithOpenAi1024({
  prompt,
  aspectRatio,
}: ImagePipelineInput): Promise<ImagePipelineResult> {
  const endpoint = buildOpenAi1024ImageGenerationsUrl()
  const apiKey = getOpenAi1024ApiKey(endpoint)
  const model = getOpenAi1024ImageModel()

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
    }),
    signal: AbortSignal.timeout(getOpenAi1024TimeoutMs()),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new OpenAi1024ImageApiError("1024Token 图片接口响应超时", {
        endpoint,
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
    throw new OpenAi1024ImageApiError(
      extractJsonErrorMessage(parsed) ?? response.statusText,
      {
        endpoint,
        status: response.status,
        requestId,
        contentType,
      },
    )
  }

  const imageUrl = extractImageUrl(parsed)
  if (!imageUrl) {
    throw new OpenAi1024ImageApiError(
      "1024Token 图片接口已响应，但没有返回图片",
      {
        endpoint,
        status: 502,
        requestId,
        contentType,
      },
    )
  }

  return {
    imageUrl,
    requestId,
    model,
    contentType,
    upstream: "openai_1024",
    endpoint,
  }
}

async function generateImageWithIthnikProvider(input: {
  prompt: string
  provider: ImageProvider
  upstream: Extract<ImageGenerationUpstream, "ithnik_gemini" | "ithnik_openai">
  aspectRatio: ImageAspectRatio
}) {
  const model = getIthnikImageModel(input.provider)
  const { data, requestId } = await createIthnikImageCompletion({
    provider: input.provider,
    prompt: input.prompt,
    aspectRatio: input.aspectRatio,
    extraBody: getIthnikImageNativeParams(input.aspectRatio),
    timeoutMs: Math.max(getIthnikImageTimeoutMs(), ITHNIK_IMAGE_PIPELINE_TIMEOUT_MS),
  })

  const imageUrl = extractImageUrl(data)
  if (!imageUrl) {
    throw new IthnikError("模型已响应，但没有返回图片链接", {
      status: 502,
      requestId,
      details: data,
    })
  }

  return {
    imageUrl,
    requestId,
    model,
    upstream: input.upstream,
  }
}

async function generateImageWithIthnikGemini(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "gemini",
    upstream: "ithnik_gemini",
  })
}

async function generateImageWithIthnikOpenAi(
  input: ImagePipelineInput,
): Promise<ImagePipelineResult> {
  return generateImageWithIthnikProvider({
    ...input,
    provider: "openai",
    upstream: "ithnik_openai",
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
    imageUrl: `data:${mediaType};base64,${buffer.toString("base64")}`,
    requestId,
    model,
    contentType: mediaType,
    upstream: "justicewonderful",
    endpoint,
  }
}

function getPipelineCandidates(): ImagePipelineCandidate[] {
  return [
    {
      upstream: "openai_1024",
      model: getOpenAi1024ImageModel(),
      endpoint: buildOpenAi1024ImageGenerationsUrl(),
      run: generateImageWithOpenAi1024,
    },
    {
      upstream: "ithnik_gemini",
      model: getIthnikImageModel("gemini"),
      run: generateImageWithIthnikGemini,
    },
    {
      upstream: "ithnik_openai",
      model: getIthnikImageModel("openai"),
      run: generateImageWithIthnikOpenAi,
    },
    {
      upstream: "justicewonderful",
      model: getFreeFallbackImageApiModel(),
      endpoint: getFreeFallbackImageApiUrl(),
      run: generateImageWithFreeFallbackApi,
    },
  ]
}

function toFailedAttempt(
  error: unknown,
  candidate: ImagePipelineCandidate,
  durationMs: number,
): GenerateImageAttempt {
  if (error instanceof OpenAi1024ImageApiError) {
    return {
      upstream: candidate.upstream,
      attempt: 1,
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
      attempt: 1,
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
      attempt: 1,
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
    attempt: 1,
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

export async function generateVocabularyCardImage(input: {
  scene: ExpandedScene
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
}): Promise<GenerateImageResponse> {
  const prompt = buildVocabularyCardImagePrompt(
    input.scene,
    input.style,
    input.aspectRatio,
  )
  const attempts: GenerateImageAttempt[] = []
  const requestedSize = getImageGenerationSize(input.aspectRatio)
  let lastErrorStatus = 502

  for (const candidate of getPipelineCandidates()) {
    const startedAt = Date.now()

    try {
      const result = await candidate.run({
        prompt,
        aspectRatio: input.aspectRatio,
      })
      const durationMs = Date.now() - startedAt

      attempts.push({
        upstream: result.upstream,
        attempt: 1,
        ok: true,
        model: result.model,
        requestId: result.requestId,
        contentType: result.contentType,
        durationMs,
        endpoint: result.endpoint ?? candidate.endpoint,
      })

      return {
        imageUrl: result.imageUrl,
        requestId: result.requestId,
        provider: input.provider,
        model: result.model,
        prompt,
        aspectRatio: input.aspectRatio,
        requestedSize,
        warning: attempts.length > 1 ? "已自动切换备用生成线路" : null,
        upstream: result.upstream,
        attempts,
      }
    } catch (error) {
      const failedAttempt = toFailedAttempt(
        error,
        candidate,
        Date.now() - startedAt,
      )
      attempts.push(failedAttempt)
      lastErrorStatus = getAttemptStatus(failedAttempt)

      console.warn("[generate] image pipeline attempt failed:", {
        upstream: failedAttempt.upstream,
        model: failedAttempt.model,
        status: failedAttempt.status,
        requestId: failedAttempt.requestId,
        durationMs: failedAttempt.durationMs,
        message: failedAttempt.error,
      })
    }
  }

  const lastAttempt = attempts[attempts.length - 1]

  throw new ImageGenerationError("生成失败", {
    upstream: lastAttempt?.upstream ?? "justicewonderful",
    attempts,
    status: lastErrorStatus,
  })
}
