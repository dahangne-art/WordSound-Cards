import * as z from "zod"

import {
  NewApiError,
  createNewApiChatCompletion,
  extractAssistantText,
  extractJsonObject,
  getNewApiTextModel,
  getNewApiTextTimeoutMs,
} from "@/lib/newapi"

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

export async function expandSceneTopic(topic: string) {
  const trimmed = topic.trim()
  if (!trimmed) {
    throw new Error("请输入场景或主题")
  }

  const { data, requestId } = await createNewApiChatCompletion({
    model: getNewApiTextModel(),
    timeoutMs: getNewApiTextTimeoutMs(),
    temperature: 0.2,
    maxTokens: 2200,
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

  const rawText = extractAssistantText(data)
  if (!rawText) {
    throw new NewApiError("DeepSeek 未返回可解析文本，请稍后再试", {
      status: 502,
      requestId,
      details: data,
    })
  }

  const parsedJson = extractJsonObject(rawText)
  if (!parsedJson) {
    throw new NewApiError("DeepSeek 返回的 JSON 格式异常，请稍后再试", {
      status: 502,
      requestId,
      details: rawText,
    })
  }

  const parsed = schema.safeParse(parsedJson)
  if (!parsed.success) {
    throw new NewApiError("DeepSeek 返回结构不符合预期，请稍后再试", {
      status: 502,
      requestId,
      details: parsed.error.issues,
    })
  }

  return parsed.data
}
