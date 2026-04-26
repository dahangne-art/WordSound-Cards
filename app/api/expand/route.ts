import * as z from "zod"

import {
  createIthnikChatCompletion,
  extractAssistantText,
  extractJsonObject,
  getIthnikTextModel,
  getIthnikTextTimeoutMs,
  IthnikError,
} from "@/lib/ithnik"
import { getRequestIp } from "@/src/server/auth/request"
import { requireUser } from "@/src/server/auth/session"
import {
  ApiRateLimitError,
  recordApiRateLimitedEvent,
} from "@/src/server/services/api-rate-limit-service"
import { errorToResponse } from "@/src/server/utils/error-response"

const TOPIC_MAX_LENGTH = 120

const schema = z.object({
  scene: z.object({
    en: z.string().describe("English title of the scene, 2-5 words"),
    zh: z.string().describe("中文场景标题，4-8 字"),
    description: z
      .string()
      .describe(
        "English one-sentence description of the illustration scene, used as part of the image prompt",
      ),
  }),
  words: z
    .array(
      z.object({
        en: z.string().describe("English word or short phrase, lowercase"),
        ipa: z.string().describe("IPA phonetic, wrapped in brackets, e.g. [ˈæpəl]"),
        zh: z.string().describe("中文释义，2-6 字"),
      }),
    )
    .min(8)
    .max(14)
    .describe("8-14 vocabulary items directly visible in the scene"),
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

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const { input } = (await req.json()) as { input?: string }
    const topic = (input ?? "").trim()

    if (!topic) {
      return Response.json({ error: "请输入场景或主题" }, { status: 400 })
    }

    if (topic.length > TOPIC_MAX_LENGTH) {
      return Response.json(
        { error: `主题最多 ${TOPIC_MAX_LENGTH} 个字符` },
        { status: 400 },
      )
    }

    await recordApiRateLimitedEvent({
      scope: "expand_scene",
      identifier: String(user.id),
      clientIp: getRequestIp(req),
      windowSeconds: 10 * 60,
      maxPerIdentifier: 20,
      maxPerIp: 60,
    })

    const { data, requestId } = await createIthnikChatCompletion({
      model: getIthnikTextModel(),
      timeoutMs: getIthnikTextTimeoutMs(),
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
          content: buildExpandPrompt(topic),
        },
      ],
    })

    const rawText = extractAssistantText(data)
    if (!rawText) {
      console.error("[ithnik] expand missing text:", { requestId, data })
      return Response.json(
        { error: "ITHNIK 未返回可解析文本，请稍后再试" },
        { status: 502 },
      )
    }

    const parsedJson = extractJsonObject(rawText)
    if (!parsedJson) {
      console.error("[ithnik] expand invalid json:", {
        requestId,
        rawText,
      })
      return Response.json(
        { error: "ITHNIK 返回的 JSON 格式异常，请稍后再试" },
        { status: 502 },
      )
    }

    const parsed = schema.safeParse(parsedJson)
    if (!parsed.success) {
      console.error("[ithnik] expand schema mismatch:", {
        requestId,
        issues: parsed.error.issues,
        rawText,
      })
      return Response.json(
        { error: "ITHNIK 返回结构不符合预期，请稍后再试" },
        { status: 502 },
      )
    }

    return Response.json(parsed.data)
  } catch (err) {
    if (err instanceof IthnikError) {
      console.error("[ithnik] expand upstream error:", {
        message: err.message,
        status: err.status,
        requestId: err.requestId,
        details: err.details,
      })

      const message = err.message.includes("超时")
        ? "ITHNIK 响应超时，请稍后重试"
        : "场景拆解失败，请稍后再试"

      return Response.json({ error: message }, { status: 502 })
    }

    if (err instanceof ApiRateLimitError) {
      return Response.json(
        {
          error: err.message,
          retryAfterSeconds: err.retryAfterSeconds,
        },
        { status: 429 },
      )
    }

    if (
      err instanceof Error &&
      (err.message === "UNAUTHORIZED" ||
        err.message === "FORBIDDEN" ||
        err.message === "ACCOUNT_DISABLED")
    ) {
      return errorToResponse(err)
    }

    console.error("[ithnik] expand error:", err)
    return Response.json(
      { error: "场景拆解失败，请稍后再试" },
      { status: 500 },
    )
  }
}
