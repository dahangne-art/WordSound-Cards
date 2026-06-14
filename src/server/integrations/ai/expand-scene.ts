import * as z from "zod"

import {
  IthnikError,
  createIthnikChatCompletion,
  extractAssistantText,
  extractJsonObject,
  getIthnikTextModel,
  getIthnikTextTimeoutMs,
} from "@/lib/ithnik"
import { isOpenSourceSingleUserMode } from "@/src/server/config/local-app-settings"

const schema = z.object({
  scene: z.object({
    en: z.string(),
    zh: z.string(),
    description: z.string(),
  }),
  words: z
    .array(
      z.object({
        en: z.string(),
        ipa: z.string(),
        zh: z.string(),
      }),
    )
    .min(8)
    .max(14),
})

type ExpandedSceneResult = z.infer<typeof schema>

function buildExpandPrompt(topic: string) {
  return [
    `主题：${topic}`,
    "",
    "请返回一个 JSON 对象，不要使用 Markdown 代码块，不要输出额外说明。",
    'JSON 结构必须是：{"scene":{"en":"","zh":"","description":""},"words":[{"en":"","ipa":"","zh":""}]}',
    "要求：",
    "1. 只保留单一插画里能够被清晰画出来并标注的具体名词或短语。",
    "2. scene.en 用 2-5 个英文单词；scene.zh 用 4-8 个中文字符。",
    "3. scene.description 写 1 句英文画面描述，方便后续文生图。",
    "4. words 返回 8-14 个词，优先 10 个左右。",
    "5. en 一律小写；ipa 必须带方括号；zh 保持 2-6 个字。",
    "6. 避免抽象概念、重复词和难以画出的内容。",
  ].join("\n")
}

function normalizeMeaning(value: string) {
  return value
    .replace(/^[a-z]+\.\s*/i, "")
    .split(/[。.;；]/)[0]
    ?.replace(/^\s*[，,、]\s*/, "")
    .replace(/\s*\d+\s*$/, "")
    .replace(/[。.;；，,、\s]+$/g, "")
    .trim()
}

function parseWordLine(line: string) {
  const match = line
    .trim()
    .match(/^\d+\s*[.)、]?\s*([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)?)\s*(\[[^\]]+])?/i)
  if (!match) return null

  const en = match[1]?.trim().toLowerCase()
  if (!en) return null

  const ipa = match[2]?.trim() || `[${en}]`
  const meaning = normalizeMeaning(line.slice(match[0].length))
  if (!meaning || !/[\u3400-\u9fff]/.test(meaning)) return null

  return {
    en,
    ipa,
    zh: meaning,
  }
}

function buildLocalExpandedScene(topic: string): ExpandedSceneResult | null {
  const seen = new Set<string>()
  const words = topic
    .split(/\r?\n/)
    .map(parseWordLine)
    .filter((word): word is NonNullable<ReturnType<typeof parseWordLine>> =>
      Boolean(word),
    )
    .filter((word) => {
      if (seen.has(word.en)) return false
      seen.add(word.en)
      return true
    })
    .slice(0, 14)

  if (words.length < 8) return null

  const topicLower = topic.toLowerCase()
  const isTheatreScene =
    topicLower.includes("theatre") ||
    topicLower.includes("play") ||
    topic.includes("剧场") ||
    topic.includes("戏院")
  const scene = isTheatreScene
    ? {
        en: "theatre scene",
        zh: "剧场场景",
        description:
          "A theatre audience scene with clear visual cues for each vocabulary label.",
      }
    : {
        en: "vocabulary scene",
        zh: "单词场景",
        description:
          "A single coherent educational scene with clear visual cues for each vocabulary label.",
      }

  return {
    scene,
    words,
  }
}

function fallbackOrThrow(topic: string, error: IthnikError): ExpandedSceneResult {
  const fallback = buildLocalExpandedScene(topic)
  if (fallback) {
    console.warn("[expand-scene] using local word-list fallback:", {
      message: error.message,
      status: error.status,
      requestId: error.requestId,
      wordCount: fallback.words.length,
    })

    return fallback
  }

  throw error
}

export async function expandSceneTopic(topic: string) {
  const trimmed = topic.trim()
  if (!trimmed) {
    throw new Error("请输入场景或主题")
  }

  if (isOpenSourceSingleUserMode()) {
    const localExpandedScene = buildLocalExpandedScene(trimmed)
    if (localExpandedScene) {
      return localExpandedScene
    }
  }

  let data: unknown
  let requestId: string | null = null

  try {
    const result = await createIthnikChatCompletion({
      model: getIthnikTextModel(),
      timeoutMs: getIthnikTextTimeoutMs(),
      temperature: 0.2,
      maxTokens: 4000,
      messages: [
        {
          role: "system",
          content:
            "你是一名英语教材编辑，擅长把一个学习主题拆解成单一插画中可视化的 8-14 个核心词汇。你必须只输出合法 JSON。",
        },
        {
          role: "user",
          content: buildExpandPrompt(trimmed),
        },
      ],
    })
    data = result.data
    requestId = result.requestId
  } catch (error) {
    if (error instanceof IthnikError) {
      return fallbackOrThrow(trimmed, error)
    }

    throw error
  }

  const rawText = extractAssistantText(data)
  if (!rawText) {
    return fallbackOrThrow(
      trimmed,
      new IthnikError("ITHNIK 未返回可解析文本，请稍后再试", {
        status: 502,
        requestId,
        details: data,
      }),
    )
  }

  const parsedJson = extractJsonObject(rawText)
  if (!parsedJson) {
    return fallbackOrThrow(
      trimmed,
      new IthnikError("ITHNIK 返回的 JSON 格式异常，请稍后再试", {
        status: 502,
        requestId,
        details: rawText,
      }),
    )
  }

  const parsed = schema.safeParse(parsedJson)
  if (!parsed.success) {
    return fallbackOrThrow(
      trimmed,
      new IthnikError("ITHNIK 返回结构不符合预期，请稍后再试", {
        status: 502,
        requestId,
        details: parsed.error.issues,
      }),
    )
  }

  return parsed.data
}
