import { z } from "zod"

import {
  LOCAL_DEFAULT_IMAGE_BASE_URL,
  LOCAL_DEFAULT_IMAGE_MODEL,
  LOCAL_DEFAULT_TEXT_BASE_URL,
  LOCAL_DEFAULT_TEXT_MODEL,
} from "@/src/server/config/local-setup-defaults"
import { isOpenSourceSingleUserMode } from "@/src/server/config/local-app-settings"
import { createSetupTestToken } from "@/src/server/config/setup-test-token"
import { fail, ok } from "@/src/server/utils/http"

const setupTestSchema = z.object({
  ai: z.object({
    baseUrl: z.string().trim().optional(),
    apiKey: z.string().trim().min(1, "请填写图片接口 API Key"),
    imageModel: z.string().trim().optional(),
    textApiKey: z.string().trim().min(1, "请填写 DeepSeek API Key"),
  }),
})

type ModelListResponse = {
  data?: Array<{ id?: string; model_name?: string; name?: string }>
}

function normalizeBaseUrl(value: string | undefined, fallback: string) {
  return (value?.trim() || fallback).replace(/\/+$/, "")
}

function buildEndpoint(baseUrl: string, path: string) {
  const normalized = baseUrl.replace(/\/+$/, "")
  return normalized.endsWith("/v1")
    ? `${normalized}${path}`
    : `${normalized}/v1${path}`
}

function extractErrorMessage(data: unknown, fallback: string) {
  if (!data || typeof data !== "object") return fallback
  const record = data as Record<string, unknown>
  const error = record.error
  if (typeof error === "string" && error.trim()) return error.trim()
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message
    if (typeof message === "string" && message.trim()) return message.trim()
  }
  const message = record.message
  return typeof message === "string" && message.trim() ? message.trim() : fallback
}

async function readResponseJson(response: Response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { message: text.slice(0, 500) }
  }
}

function modelListHasModel(data: unknown, model: string) {
  const list = (data as ModelListResponse | null)?.data
  if (!Array.isArray(list) || list.length === 0) return true
  return list.some((item) => [item.id, item.model_name, item.name].includes(model))
}

async function testModelsEndpoint(input: {
  label: string
  baseUrl: string
  apiKey: string
  model: string
}) {
  const endpoint = buildEndpoint(input.baseUrl, "/models")
  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
    },
    signal: AbortSignal.timeout(15_000),
  })
  const data = await readResponseJson(response)

  if (!response.ok) {
    throw new Error(
      `${input.label} 测试失败：${extractErrorMessage(
        data,
        `HTTP ${response.status}`,
      )}`,
    )
  }

  if (!modelListHasModel(data, input.model)) {
    throw new Error(`${input.label} 测试失败：当前 Key 不支持模型 ${input.model}`)
  }
}

async function testDeepSeekChat(input: {
  apiKey: string
  model: string
}) {
  const endpoint = buildEndpoint(LOCAL_DEFAULT_TEXT_BASE_URL, "/chat/completions")
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 1,
      temperature: 0,
    }),
    signal: AbortSignal.timeout(20_000),
  })
  const data = await readResponseJson(response)

  if (!response.ok) {
    throw new Error(
      `DeepSeek 测试失败：${extractErrorMessage(data, `HTTP ${response.status}`)}`,
    )
  }
}

export async function POST(request: Request) {
  try {
    if (!isOpenSourceSingleUserMode()) {
      return fail("当前部署未开启本地开源模式", 404)
    }

    const body = setupTestSchema.parse(await request.json())
    const imageBaseUrl = normalizeBaseUrl(
      body.ai.baseUrl,
      LOCAL_DEFAULT_IMAGE_BASE_URL,
    )
    const imageModel = body.ai.imageModel?.trim() || LOCAL_DEFAULT_IMAGE_MODEL

    await testModelsEndpoint({
      label: "图片接口",
      baseUrl: imageBaseUrl,
      apiKey: body.ai.apiKey,
      model: imageModel,
    })

    await testDeepSeekChat({
      apiKey: body.ai.textApiKey,
      model: LOCAL_DEFAULT_TEXT_MODEL,
    })

    return ok({
      success: true,
      testToken: createSetupTestToken({
        imageBaseUrl,
        imageApiKey: body.ai.apiKey,
        imageModel,
        textBaseUrl: LOCAL_DEFAULT_TEXT_BASE_URL,
        textApiKey: body.ai.textApiKey,
        textModel: LOCAL_DEFAULT_TEXT_MODEL,
      }),
      checked: {
        imageBaseUrl,
        imageModel,
        textBaseUrl: LOCAL_DEFAULT_TEXT_BASE_URL,
        textModel: LOCAL_DEFAULT_TEXT_MODEL,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail(error.issues[0]?.message ?? "测试参数不完整", 400)
    }

    console.error("[setup] test failed:", error)
    return fail(error instanceof Error ? error.message : "配置测试失败", 400)
  }
}
