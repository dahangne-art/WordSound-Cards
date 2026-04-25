import type { ImageAspectRatio, ImageProvider } from "@/types/generator"

type IthnikRole = "system" | "user" | "assistant"
type IthnikGatewayScope = "text" | "image"

export type IthnikMessage = {
  role: IthnikRole
  content: string
}

type IthnikChatOptions = {
  model: string
  messages: IthnikMessage[]
  gateway?: IthnikGatewayScope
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
  aspectRatio?: ImageAspectRatio
  size?: string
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

const DEFAULT_TEXT_MODEL = "deepseek-v3.2"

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
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) {
      return value
    }
  }

  return null
}

export function getIthnikBaseUrl(scope: IthnikGatewayScope = "image") {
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

function buildOpenAiCompatibleUrl(scope: IthnikGatewayScope = "image") {
  const baseUrl = getIthnikBaseUrl(scope)
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`
}

function buildGeminiGenerateContentUrl(model: string) {
  const baseUrl = getIthnikBaseUrl("image")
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

function getGatewayApiKey(scope: IthnikGatewayScope = "image") {
  const apiKey =
    scope === "text"
      ? readGatewayEnv(
          "ITHNIK_TEXT_API_KEY",
          "DEEPSEEK_API_KEY",
          "ITHNIK_API_KEY",
          "NEWAPI_API_KEY",
        )
      : readGatewayEnv("ITHNIK_API_KEY", "NEWAPI_API_KEY")

  if (!apiKey) {
    const message =
      scope === "text"
        ? "缺少环境变量 ITHNIK_TEXT_API_KEY（兼容回退 ITHNIK_API_KEY / NEWAPI_API_KEY）"
        : "缺少环境变量 ITHNIK_API_KEY（兼容回退 NEWAPI_API_KEY）"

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
  const apiKey = getGatewayApiKey(gateway)

  const response = await fetch(buildOpenAiCompatibleUrl(gateway), {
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
  if (options.provider === "gemini") {
    return createIthnikGeminiImageCompletion(options)
  }

  return createIthnikOpenAiImageCompletion(options)
}

async function createIthnikOpenAiImageCompletion(
  options: IthnikImageOptions,
): Promise<IthnikChatResult> {
  const { data, requestId } = await createIthnikChatCompletion({
    model: getIthnikImageModel(options.provider),
    gateway: "image",
    timeoutMs: options.timeoutMs ?? getIthnikImageTimeoutMs(),
    retry: options.retry,
    extraBody: options.extraBody,
    messages: [
      {
        role: "user",
        content: options.prompt,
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
  const apiKey = getGatewayApiKey()
  const model = getIthnikImageModel("gemini")
  const response = await fetch(
    buildGeminiGenerateContentUrl(model),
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
            ],
          },
        ],
        messages: [
          {
            role: "user",
            content: options.prompt,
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
  if (!data || typeof data !== "object") return null

  const openAiContent = readRecord(data, "choices", 0, "message", "content")
  const openAiText = normalizeTextContent(openAiContent)
  if (openAiText) return openAiText

  const geminiContent = readRecord(data, "candidates", 0, "content", "parts")
  if (Array.isArray(geminiContent)) {
    const text = geminiContent
      .map((part) =>
        part && typeof part === "object" && typeof part.text === "string"
          ? part.text
          : "",
      )
      .filter(Boolean)
      .join("\n")
      .trim()

    if (text) return text
  }

  return null
}

export function extractImageUrl(data: unknown): string | null {
  const directUrl = readStringAtPaths(data, [
    ["data", 0, "url"],
    ["images", 0, "url"],
    ["choices", 0, "message", "images", 0, "url"],
  ])
  if (directUrl) return directUrl

  const base64Payload = readStringAtPaths(data, [
    ["data", 0, "b64_json"],
    ["choices", 0, "message", "images", 0, "b64_json"],
  ])
  if (base64Payload) {
    return `data:image/png;base64,${base64Payload}`
  }

  const geminiInlineImage = readGeminiInlineImage(data)
  if (geminiInlineImage) {
    return `data:${geminiInlineImage.mediaType};base64,${geminiInlineImage.base64}`
  }

  const file = readImageFile(data)
  if (file) {
    return `data:${file.mediaType};base64,${file.base64}`
  }

  const text = extractAssistantText(data)
  if (!text) return null

  const markdownMatch = text.match(/!\[[^\]]*]\((https?:\/\/[^)\s]+)\)/)
  if (markdownMatch?.[1]) return markdownMatch[1]

  const urlMatch = text.match(/https?:\/\/\S+/)
  if (urlMatch?.[0]) {
    return urlMatch[0].replace(/[),.;]+$/, "")
  }

  return null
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
  const files = readRecord(input, "files")
  if (!Array.isArray(files)) return null

  const file = files.find(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof item.mediaType === "string" &&
      item.mediaType.startsWith("image/") &&
      typeof item.base64 === "string",
  )

  if (!file || typeof file !== "object") return null

  const imageFile = file as {
    mediaType?: string
    base64?: string
  }

  return {
    mediaType: imageFile.mediaType ?? "image/png",
    base64: imageFile.base64 ?? "",
  }
}

function readGeminiInlineImage(input: unknown) {
  const parts = readRecord(input, "candidates", 0, "content", "parts")
  if (!Array.isArray(parts)) return null

  const imagePart = parts.find(
    (item) =>
      item &&
      typeof item === "object" &&
      item.inlineData &&
      typeof item.inlineData === "object" &&
      typeof item.inlineData.data === "string",
  ) as
    | {
        inlineData?: {
          mimeType?: string
          data?: string
        }
      }
    | undefined

  if (!imagePart?.inlineData?.data) {
    return null
  }

  return {
    mediaType: imagePart.inlineData.mimeType ?? "image/png",
    base64: imagePart.inlineData.data,
  }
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
