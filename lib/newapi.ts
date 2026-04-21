import type { ImageProvider } from "@/types/generator"

type NewApiRole = "system" | "user" | "assistant"

export type NewApiMessage = {
  role: NewApiRole
  content: string
}

type NewApiChatOptions = {
  model: string
  messages: NewApiMessage[]
  timeoutMs?: number
  temperature?: number
  maxTokens?: number
  extraBody?: Record<string, unknown>
}

type NewApiChatResult = {
  data: unknown
  requestId: string | null
}

const DEFAULT_BASE_URL = "https://newapi.pockgo.com"
const DEFAULT_IMAGE_TIMEOUT_MS = 90_000
const DEFAULT_TEXT_TIMEOUT_MS = 90_000

const DEFAULT_IMAGE_MODELS: Record<ImageProvider, string> = {
  gemini: "gemini-3.1-flash-image-preview",
  jimeng: "jimeng-4.5-4k",
}

const DEFAULT_TEXT_MODEL = "deepseek-v3.2"

export class NewApiError extends Error {
  status: number
  requestId: string | null
  details?: unknown

  constructor(
    message: string,
    options?: {
      status?: number
      requestId?: string | null
      details?: unknown
    },
  ) {
    super(message)
    this.name = "NewApiError"
    this.status = options?.status ?? 500
    this.requestId = options?.requestId ?? null
    this.details = options?.details
  }
}

export function getNewApiBaseUrl() {
  return (process.env.NEWAPI_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
}

export function getNewApiImageModel(provider: ImageProvider) {
  const envName =
    provider === "gemini"
      ? "NEWAPI_GEMINI_IMAGE_MODEL"
      : "NEWAPI_JIMENG_IMAGE_MODEL"

  return process.env[envName]?.trim() || DEFAULT_IMAGE_MODELS[provider]
}

export function getNewApiTextModel() {
  return process.env.NEWAPI_DEEPSEEK_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL
}

export function getNewApiImageTimeoutMs() {
  return parseTimeout(process.env.NEWAPI_IMAGE_TIMEOUT_MS, DEFAULT_IMAGE_TIMEOUT_MS)
}

export function getNewApiTextTimeoutMs() {
  return parseTimeout(process.env.NEWAPI_TEXT_TIMEOUT_MS, DEFAULT_TEXT_TIMEOUT_MS)
}

export async function createNewApiChatCompletion(
  options: NewApiChatOptions,
): Promise<NewApiChatResult> {
  const apiKey = process.env.NEWAPI_API_KEY?.trim()
  if (!apiKey) {
    throw new NewApiError("缺少环境变量 NEWAPI_API_KEY，请先完成 NewAPI 配置")
  }

  const response = await fetch(`${getNewApiBaseUrl()}/v1/chat/completions`, {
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
      options.timeoutMs ?? getNewApiTextTimeoutMs(),
    ),
  }).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new NewApiError("上游模型响应超时，请稍后重试")
    }

    throw error
  })

  const requestId = response.headers.get("x-oneapi-request-id")
  const rawText = await response.text()
  const parsed = tryParseJson(rawText)

  if (!response.ok) {
    throw new NewApiError(extractErrorMessage(parsed) ?? response.statusText, {
      status: response.status,
      requestId,
      details: parsed ?? rawText,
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

function parseTimeout(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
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
