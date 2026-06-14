import type { ImageAspectRatio, ImageProvider } from "@/types/generator"
import { readRuntimeEnv } from "@/src/server/config/local-app-settings"

type IthnikRole = "system" | "user" | "assistant"
type IthnikGatewayScope = "text" | "image"

export type IthnikMessage = {
  role: IthnikRole
  content: string | Array<Record<string, unknown>>
}

type IthnikChatOptions = {
  model: string
  messages: IthnikMessage[]
  gateway?: IthnikGatewayScope
  imageProvider?: ImageProvider
  apiKeyEnvNames?: string[]
  baseUrl?: string
  timeoutMs?: number
  temperature?: number
  maxTokens?: number
  extraBody?: Record<string, unknown>
  retry?: IthnikRetryOptions
}

type IthnikChatResult = {
  data: unknown
  requestId: string | null
}

type IthnikImageOptions = {
  provider: ImageProvider
  prompt: string
  referenceImageUrls?: string[]
  aspectRatio?: ImageAspectRatio
  size?: string
  model?: string
  endpointMode?: "chat" | "native"
  apiKeyEnvNames?: string[]
  baseUrl?: string
  extraBody?: Record<string, unknown>
  timeoutMs?: number
  retry?: IthnikRetryOptions
}

type IthnikRetryOptions = {
  maxAttempts?: number
  baseDelayMs?: number
  maxDelayMs?: number
}

const DEFAULT_BASE_URL = "https://token.ithinkai.cn/v1"
const DEFAULT_IMAGE_TIMEOUT_MS = 90_000
const DEFAULT_TEXT_TIMEOUT_MS = 90_000
const DEFAULT_RETRY_MAX_ATTEMPTS = 4
const DEFAULT_RETRY_BASE_DELAY_MS = 2_500
const DEFAULT_RETRY_MAX_DELAY_MS = 15_000
const RETRYABLE_STATUS_CODES = new Set([408, 409, 425, 429, 500, 502, 503, 504])

const DEFAULT_IMAGE_MODELS: Record<ImageProvider, string> = {
  gemini: "gemini-3.1-flash-image-preview",
  openai: "gpt-image-2",
}

const DEFAULT_TEXT_MODEL = "deepseek-v4-flash"

export class IthnikError extends Error {
  status: number
  requestId: string | null
  details?: unknown
  retryAfterMs?: number

  constructor(
    message: string,
    options?: {
      status?: number
      requestId?: string | null
      details?: unknown
      retryAfterMs?: number
    },
  ) {
    super(message)
    this.name = "IthnikError"
    this.status = options?.status ?? 500
    this.requestId = options?.requestId ?? null
    this.details = options?.details
    this.retryAfterMs = options?.retryAfterMs
  }
}

function readGatewayEnv(...names: string[]) {
  return readRuntimeEnv(...names)
}

export function getIthnikBaseUrl(
  scope: IthnikGatewayScope = "image",
  override?: string | null,
) {
  if (override?.trim()) {
    return override.trim().replace(/\/+$/, "")
  }

  const baseUrl =
    scope === "text"
      ? readGatewayEnv(
          "ITHNIK_TEXT_BASE_URL",
          "DEEPSEEK_BASE_URL",
          "ITHNIK_BASE_URL",
          "NEWAPI_BASE_URL",
        )
      : readGatewayEnv("ITHNIK_BASE_URL", "NEWAPI_BASE_URL")

  return (baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
}

function buildOpenAiCompatibleUrl(
  scope: IthnikGatewayScope = "image",
  baseUrlOverride?: string | null,
) {
  const baseUrl = getIthnikBaseUrl(scope, baseUrlOverride)
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`
}

function buildGeminiGenerateContentUrl(
  model: string,
  baseUrlOverride?: string | null,
) {
  const baseUrl = getIthnikBaseUrl("image", baseUrlOverride)
  const origin = baseUrl.endsWith("/v1") ? baseUrl.slice(0, -3) : baseUrl
  return `${origin}/v1beta/models/${model}:generateContent`
}

export function getIthnikImageModel(provider: ImageProvider) {
  const envName =
    provider === "gemini"
      ? readGatewayEnv("ITHNIK_GEMINI_IMAGE_MODEL", "NEWAPI_GEMINI_IMAGE_MODEL")
      : readGatewayEnv("ITHNIK_OPENAI_IMAGE_MODEL", "NEWAPI_OPENAI_IMAGE_MODEL")

  return envName || DEFAULT_IMAGE_MODELS[provider]
}

export function getIthnikTextModel() {
  return (
    readGatewayEnv(
      "ITHNIK_TEXT_MODEL",
      "ITHNIK_DEEPSEEK_TEXT_MODEL",
      "NEWAPI_DEEPSEEK_TEXT_MODEL",
    ) || DEFAULT_TEXT_MODEL
  )
}

export function getIthnikImageTimeoutMs() {
  return parseTimeout(
    readGatewayEnv("ITHNIK_IMAGE_TIMEOUT_MS", "NEWAPI_IMAGE_TIMEOUT_MS"),
    DEFAULT_IMAGE_TIMEOUT_MS,
  )
}

export function getIthnikTextTimeoutMs() {
  return parseTimeout(
    readGatewayEnv("ITHNIK_TEXT_TIMEOUT_MS", "NEWAPI_TEXT_TIMEOUT_MS"),
    DEFAULT_TEXT_TIMEOUT_MS,
  )
}

function getIthnikMaxAttempts(options?: IthnikRetryOptions) {
  return Math.max(
    1,
    options?.maxAttempts ??
      parsePositiveInteger(
        readGatewayEnv("ITHNIK_MAX_ATTEMPTS", "NEWAPI_MAX_ATTEMPTS"),
        DEFAULT_RETRY_MAX_ATTEMPTS,
      ),
  )
}

function getIthnikRetryBaseDelayMs(options?: IthnikRetryOptions) {
  return Math.max(
    0,
    options?.baseDelayMs ??
      parsePositiveInteger(
        readGatewayEnv("ITHNIK_RETRY_BASE_DELAY_MS", "NEWAPI_RETRY_BASE_DELAY_MS"),
        DEFAULT_RETRY_BASE_DELAY_MS,
      ),
  )
}

function getIthnikRetryMaxDelayMs(options?: IthnikRetryOptions) {
  return Math.max(
    0,
    options?.maxDelayMs ??
      parsePositiveInteger(
        readGatewayEnv("ITHNIK_RETRY_MAX_DELAY_MS", "NEWAPI_RETRY_MAX_DELAY_MS"),
        DEFAULT_RETRY_MAX_DELAY_MS,
      ),
  )
}

function getGatewayApiKey(
  scope: IthnikGatewayScope = "image",
  imageProvider?: ImageProvider,
  apiKeyEnvNames?: string[],
) {
  const apiKeyOverride = apiKeyEnvNames?.length
    ? readGatewayEnv(...apiKeyEnvNames)
    : null
  const apiKey =
    apiKeyOverride ??
    (scope === "text"
      ? readGatewayEnv(
          "ITHNIK_TEXT_API_KEY",
          "DEEPSEEK_API_KEY",
          "ITHNIK_API_KEY",
          "NEWAPI_API_KEY",
        )
      : imageProvider === "gemini"
        ? readGatewayEnv(
            "ITHNIK_GEMINI_IMAGE_API_KEY",
            "ITHNIK_IMAGE_API_KEY",
            "ITHNIK_API_KEY",
            "NEWAPI_API_KEY",
          )
        : imageProvider === "openai"
          ? readGatewayEnv(
              "ITHNIK_OPENAI_IMAGE_API_KEY",
              "ITHNIK_IMAGE_API_KEY",
              "ITHNIK_API_KEY",
              "NEWAPI_API_KEY",
            )
          : readGatewayEnv(
              "ITHNIK_IMAGE_API_KEY",
              "ITHNIK_API_KEY",
              "NEWAPI_API_KEY",
            )
      )

  if (!apiKey) {
    const message =
      scope === "text"
        ? "缺少环境变量 ITHNIK_TEXT_API_KEY（兼容回退 ITHNIK_API_KEY / NEWAPI_API_KEY）"
        : imageProvider === "gemini"
          ? "缺少环境变量 ITHNIK_GEMINI_IMAGE_API_KEY（兼容回退 ITHNIK_IMAGE_API_KEY / ITHNIK_API_KEY / NEWAPI_API_KEY）"
          : imageProvider === "openai"
            ? "缺少环境变量 ITHNIK_OPENAI_IMAGE_API_KEY（兼容回退 ITHNIK_IMAGE_API_KEY / ITHNIK_API_KEY / NEWAPI_API_KEY）"
            : "缺少环境变量 ITHNIK_IMAGE_API_KEY（兼容回退 ITHNIK_API_KEY / NEWAPI_API_KEY）"

    throw new IthnikError(message)
  }

  return apiKey
}

export async function createIthnikChatCompletion(
  options: IthnikChatOptions,
): Promise<IthnikChatResult> {
  return runIthnikWithRetry("chat", options.retry, () =>
    createIthnikChatCompletionOnce(options),
  )
}

async function createIthnikChatCompletionOnce(
  options: IthnikChatOptions,
): Promise<IthnikChatResult> {
  const gateway = options.gateway ?? "text"
  const apiKey = getGatewayApiKey(
    gateway,
    options.imageProvider,
    options.apiKeyEnvNames,
  )

  const response = await fetch(buildOpenAiCompatibleUrl(gateway, options.baseUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: false,
      ...(typeof options.temperature === "number"
        ? { temperature: options.temperature }
        : {}),
      ...(typeof options.maxTokens === "number"
        ? { max_tokens: options.maxTokens }
        : {}),
      ...(options.extraBody ?? {}),
    }),
    signal: AbortSignal.timeout(
      options.timeoutMs ?? getIthnikTextTimeoutMs(),
    ),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new IthnikError("上游模型响应超时，请稍后重试", {
        status: 504,
      })
    }

    throw error
  })

  const requestId = response.headers.get("x-oneapi-request-id")
  const rawText = await response.text()
  const parsed = tryParseJson(rawText)

  if (!response.ok) {
    throw new IthnikError(extractErrorMessage(parsed) ?? response.statusText, {
      status: response.status,
      requestId,
      details: parsed ?? rawText,
      retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")),
    })
  }

  return {
    data: parsed ?? rawText,
    requestId,
  }
}

export async function createIthnikImageCompletion(
  options: IthnikImageOptions,
): Promise<IthnikChatResult> {
  const endpointMode =
    options.endpointMode ??
    (readGatewayEnv("ITHNIK_GEMINI_IMAGE_ENDPOINT")?.toLowerCase() === "native"
      ? "native"
      : "chat")

  if (
    options.provider === "gemini" &&
    endpointMode === "native"
  ) {
    return createIthnikGeminiImageCompletion(options)
  }

  return createIthnikOpenAiImageCompletion(options)
}

async function createIthnikOpenAiImageCompletion(
  options: IthnikImageOptions,
): Promise<IthnikChatResult> {
  const model = options.model ?? getIthnikImageModel(options.provider)
  const referenceImageUrls = (options.referenceImageUrls ?? [])
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, 4)
  const content: IthnikMessage["content"] = referenceImageUrls.length
    ? [
        {
          type: "text",
          text: options.prompt,
        },
        ...referenceImageUrls.map((url) => ({
          type: "image_url",
          image_url: { url },
        })),
      ]
    : options.prompt
  const { data, requestId } = await createIthnikChatCompletion({
    model,
    gateway: "image",
    imageProvider: options.provider,
    apiKeyEnvNames: options.apiKeyEnvNames,
    baseUrl: options.baseUrl,
    timeoutMs: options.timeoutMs ?? getIthnikImageTimeoutMs(),
    retry: options.retry,
    extraBody: options.extraBody,
    messages: [
      {
        role: "user",
        content,
      },
    ],
  })

  return {
    data,
    requestId,
  }
}

async function createIthnikGeminiImageCompletion(
  options: IthnikImageOptions,
): Promise<IthnikChatResult> {
  return runIthnikWithRetry("gemini-image", options.retry, () =>
    createIthnikGeminiImageCompletionOnce(options),
  )
}

async function createIthnikGeminiImageCompletionOnce(
  options: IthnikImageOptions,
): Promise<IthnikChatResult> {
  const apiKey = getGatewayApiKey("image", "gemini", options.apiKeyEnvNames)
  const model = options.model ?? getIthnikImageModel("gemini")
  const referenceImageUrls = (options.referenceImageUrls ?? [])
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, 4)
  const openAiContent: IthnikMessage["content"] = referenceImageUrls.length
    ? [
        {
          type: "text",
          text: options.prompt,
        },
        ...referenceImageUrls.map((url) => ({
          type: "image_url",
          image_url: { url },
        })),
      ]
    : options.prompt
  const response = await fetch(
    buildGeminiGenerateContentUrl(model, options.baseUrl),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        contents: [
          {
            parts: [
              {
                text: options.prompt,
              },
              ...referenceImageUrls.map((url) => ({
                fileData: {
                  mimeType: "image/png",
                  fileUri: url,
                },
              })),
            ],
          },
        ],
        messages: [
          {
            role: "user",
            content: openAiContent,
          },
        ],
        stream: false,
        ...(options.extraBody ?? {}),
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? getIthnikImageTimeoutMs()),
    },
  ).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new IthnikError("上游模型响应超时，请稍后重试", {
        status: 504,
      })
    }

    throw error
  })

  const requestId = response.headers.get("x-oneapi-request-id")
  const rawText = await response.text()
  const parsed = tryParseJson(rawText)

  if (!response.ok) {
    throw new IthnikError(extractErrorMessage(parsed) ?? response.statusText, {
      status: response.status,
      requestId,
      details: parsed ?? rawText,
      retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")),
    })
  }

  return {
    data: parsed ?? rawText,
    requestId,
  }
}

export function extractAssistantText(data: unknown): string | null {
  return extractAssistantTexts(data)[0] ?? null
}

function extractAssistantTexts(data: unknown): string[] {
  if (!data || typeof data !== "object") return []

  const texts: string[] = []

  const choices = readRecord(data, "choices")
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      if (!choice || typeof choice !== "object") continue

      const choiceRecord = choice as Record<string, unknown>
      const message =
        choiceRecord.message && typeof choiceRecord.message === "object"
          ? (choiceRecord.message as Record<string, unknown>)
          : null

      for (const content of [
        message?.content,
        choiceRecord.text,
        message?.reasoning_content,
      ]) {
        const text = normalizeTextContent(content)
        if (text && !texts.includes(text)) texts.push(text)
      }
    }
  }

  const openAiContent = readRecord(data, "choices", 0, "message", "content")
  const openAiText = normalizeTextContent(openAiContent)
  if (openAiText && !texts.includes(openAiText)) texts.push(openAiText)

  const candidates = readRecord(data, "candidates")
  if (Array.isArray(candidates)) {
    for (const candidate of candidates) {
      const parts =
        candidate && typeof candidate === "object"
          ? readRecord(candidate, "content", "parts")
          : null
      if (!Array.isArray(parts)) continue

      const text = parts
        .map((part) =>
          part && typeof part === "object" && typeof part.text === "string"
            ? part.text
            : "",
        )
        .filter(Boolean)
        .join("\n")
        .trim()

      if (text) texts.push(text)
    }
  }

  return texts
}

export function extractImageUrls(data: unknown): string[] {
  const images: string[] = []
  const seen = new Set<string>()

  function add(value: unknown) {
    if (typeof value !== "string") return
    const normalized = value.trim()
    if (!normalized || seen.has(normalized)) return
    seen.add(normalized)
    images.push(normalized)
  }

  function addBase64(value: unknown, mediaType = "image/png") {
    if (typeof value !== "string" || !value.trim()) return
    add(`data:${mediaType};base64,${value.trim()}`)
  }

  function addImageRecord(value: unknown) {
    if (!value || typeof value !== "object") return
    const record = value as Record<string, unknown>
    add(record.url)
    addBase64(record.b64_json, asImageMediaType(record.mediaType) ?? "image/png")
    addBase64(record.b64Json, asImageMediaType(record.mediaType) ?? "image/png")
  }

  for (const collection of [
    readRecord(data, "data"),
    readRecord(data, "images"),
  ]) {
    if (Array.isArray(collection)) {
      for (const item of collection) addImageRecord(item)
    }
  }

  const choices = readRecord(data, "choices")
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const messageImages =
        choice && typeof choice === "object"
          ? readRecord(choice, "message", "images")
          : null
      if (Array.isArray(messageImages)) {
        for (const item of messageImages) addImageRecord(item)
      }
    }
  }

  for (const image of readGeminiInlineImages(data)) {
    addBase64(image.base64, image.mediaType)
  }

  for (const file of readImageFiles(data)) {
    addBase64(file.base64, file.mediaType)
  }

  for (const text of extractAssistantTexts(data)) {
    const dataUrlMatches = text.matchAll(
      /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=_-]+/gi,
    )
    for (const match of dataUrlMatches) {
      add(match[0])
    }

    const markdownMatches = text.matchAll(/!\[[^\]]*]\((https?:\/\/[^)\s]+)\)/g)
    for (const match of markdownMatches) {
      add(match[1])
    }

    const urlMatches = text.matchAll(/https?:\/\/\S+/g)
    for (const match of urlMatches) {
      add(match[0]?.replace(/[),.;]+$/, ""))
    }
  }

  return images
}

export function extractImageUrl(data: unknown): string | null {
  return extractImageUrls(data)[0] ?? null
}

function asImageMediaType(value: unknown) {
  if (typeof value !== "string") return null
  const normalized = value.trim().toLowerCase()
  return normalized.startsWith("image/") ? normalized : null
}

function readImageFiles(input: unknown) {
  const files = readRecord(input, "files")
  if (!Array.isArray(files)) return []

  return files
    .map((file) => {
      if (!file || typeof file !== "object") return null

      const imageFile = file as {
        mediaType?: string
        base64?: string
      }
      if (
        typeof imageFile.mediaType !== "string" ||
        !imageFile.mediaType.startsWith("image/") ||
        typeof imageFile.base64 !== "string" ||
        !imageFile.base64
      ) {
        return null
      }

      return {
        mediaType: imageFile.mediaType,
        base64: imageFile.base64,
      }
    })
    .filter((file): file is { mediaType: string; base64: string } =>
      Boolean(file),
    )
}

function readGeminiInlineImages(input: unknown) {
  const candidates = readRecord(input, "candidates")
  if (!Array.isArray(candidates)) return []

  const images: Array<{ mediaType: string; base64: string }> = []
  for (const candidate of candidates) {
    const parts =
      candidate && typeof candidate === "object"
        ? readRecord(candidate, "content", "parts")
        : null
    if (!Array.isArray(parts)) continue

    for (const part of parts) {
      if (
        !part ||
        typeof part !== "object" ||
        !part.inlineData ||
        typeof part.inlineData !== "object" ||
        typeof part.inlineData.data !== "string" ||
        !part.inlineData.data
      ) {
        continue
      }

      images.push({
        mediaType: part.inlineData.mimeType ?? "image/png",
        base64: part.inlineData.data,
      })
    }
  }

  return images
}

export function extractJsonObject(text: string): unknown | null {
  const source = stripCodeFence(text).trim()
  const start = source.indexOf("{")
  const end = source.lastIndexOf("}")

  if (start === -1 || end === -1 || end <= start) return null

  const candidate = source.slice(start, end + 1)
  return tryParseJson(candidate)
}

function parseTimeout(value: string | null | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function parsePositiveInteger(value: string | null | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function parseRetryAfterMs(value: string | null) {
  if (!value) return undefined

  const seconds = Number.parseInt(value, 10)
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000
  }

  const dateMs = Date.parse(value)
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now())
  }

  return undefined
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryableIthnikError(error: unknown) {
  if (!(error instanceof IthnikError)) {
    return false
  }

  if (RETRYABLE_STATUS_CODES.has(error.status)) {
    return true
  }

  const message = error.message.toLowerCase()
  return (
    message.includes("overloaded") ||
    message.includes("timeout") ||
    message.includes("temporar") ||
    message.includes("too many requests")
  )
}

function getRetryDelayMs(error: IthnikError, attempt: number, options?: IthnikRetryOptions) {
  if (typeof error.retryAfterMs === "number") {
    return Math.min(error.retryAfterMs, getIthnikRetryMaxDelayMs(options))
  }

  const baseDelayMs = getIthnikRetryBaseDelayMs(options)
  const maxDelayMs = getIthnikRetryMaxDelayMs(options)
  const exponentialDelay = baseDelayMs * 2 ** Math.max(0, attempt - 1)
  const jitterMs = Math.floor(Math.random() * Math.min(500, baseDelayMs))

  return Math.min(exponentialDelay + jitterMs, maxDelayMs)
}

async function runIthnikWithRetry<T>(
  operation: string,
  options: IthnikRetryOptions | undefined,
  run: () => Promise<T>,
) {
  const maxAttempts = getIthnikMaxAttempts(options)

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await run()
    } catch (error) {
      if (
        attempt >= maxAttempts ||
        !(error instanceof IthnikError) ||
        !isRetryableIthnikError(error)
      ) {
        throw error
      }

      const delayMs = getRetryDelayMs(error, attempt, options)
      console.warn("[ithnik] retryable upstream error; retrying:", {
        operation,
        attempt,
        maxAttempts,
        delayMs,
        status: error.status,
        requestId: error.requestId,
        message: error.message,
      })

      await sleep(delayMs)
    }
  }

  throw new IthnikError("上游模型响应异常，请稍后重试")
}

function tryParseJson(text: string) {
  if (!text) return null

  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function extractErrorMessage(data: unknown): string | null {
  const direct = readStringAtPaths(data, [
    ["error", "message"],
    ["message"],
  ])

  if (direct) {
    const nested = readStringAtPaths(tryParseJson(direct), [
      ["error", "message"],
      ["detail"],
    ])

    return nested ?? direct
  }

  return null
}

function stripCodeFence(text: string) {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return match?.[1] ?? text
}

function normalizeTextContent(content: unknown): string | null {
  if (typeof content === "string") return content.trim() || null

  if (Array.isArray(content)) {
    const text = content
      .map((item) => {
        if (typeof item === "string") return item
        if (item && typeof item === "object" && typeof item.text === "string") {
          return item.text
        }

        return ""
      })
      .filter(Boolean)
      .join("\n")
      .trim()

    return text || null
  }

  return null
}

function readStringAtPaths(
  input: unknown,
  paths: Array<Array<string | number>>,
): string | null {
  for (const path of paths) {
    const value = readRecord(input, ...path)
    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }
  }

  return null
}

function readImageFile(input: unknown) {
  return readImageFiles(input)[0] ?? null
}

function readGeminiInlineImage(input: unknown) {
  return readGeminiInlineImages(input)[0] ?? null
}

function readRecord(
  input: unknown,
  ...path: Array<string | number>
): unknown {
  let current: unknown = input

  for (const segment of path) {
    if (typeof segment === "number") {
      if (!Array.isArray(current)) return null
      current = current[segment]
      continue
    }

    if (!current || typeof current !== "object") return null
    current = (current as Record<string, unknown>)[segment]
  }

  return current
}
