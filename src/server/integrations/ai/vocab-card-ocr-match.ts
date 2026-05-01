import "server-only"

import { z } from "zod"

import {
  createIthnikChatCompletion,
  extractAssistantText,
  extractJsonObject,
  getIthnikTextModel,
  getIthnikTextTimeoutMs,
} from "@/lib/ithnik"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import type { PixelBox, WordItem } from "@/types/generator"

export type VocabularyCardOcrItem = {
  id: string
  text: string
  score: number
  box: PixelBox
}

export type VocabularyCardMatchedItem = {
  status: 1 | 2
  expectedEn: string
  ocrText: string
  correctedEn: string
  ocrIds: string[]
  box: PixelBox
  confidence: number
  reason?: string
}

export type VocabularyCardExtraWordItem = {
  status: 3
  ocrText: string
  ocrIds: string[]
  box: PixelBox
  confidence: number
  reason?: string
}

export type VocabularyCardMissingWordItem = {
  expectedEn: string
  reason?: string
}

export type VocabularyCardOcrMatchResult = {
  items: VocabularyCardMatchedItem[]
  extraWords: VocabularyCardExtraWordItem[]
  missingWords: VocabularyCardMissingWordItem[]
  matcher: "llm" | "rules" | "vision" | "llm_and_vision" | "rules_and_vision"
  requestId?: string | null
  warnings?: string[]
}

const modelBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
})

const modelOutputSchema = z.object({
  items: z
    .array(
      z.object({
        status: z.union([z.literal(1), z.literal(2)]),
        expectedEn: z.string(),
        ocrText: z.string().optional(),
        correctedEn: z.string().optional(),
        ocrIds: z.array(z.string()).min(1),
        box: modelBoxSchema.optional(),
        confidence: z.number().min(0).max(1).optional(),
        reason: z.string().optional(),
      }),
    )
    .default([]),
  extraWords: z
    .array(
      z.object({
        status: z.literal(3),
        ocrText: z.string().optional(),
        ocrIds: z.array(z.string()).min(1),
        box: modelBoxSchema.optional(),
        confidence: z.number().min(0).max(1).optional(),
        reason: z.string().optional(),
      }),
    )
    .default([]),
  missingWords: z
    .array(
      z.object({
        expectedEn: z.string(),
        reason: z.string().optional(),
      }),
    )
    .default([]),
})

function clampConfidence(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.min(1, value))
}

function normalizeHyphen(value: string) {
  return value.replace(/[‐‑‒–—―]/g, "-")
}

function removeLeadingListMarker(value: string) {
  return value.replace(/^\s*(?:\d{1,3}|[a-z])\s*[\).:：、]\s*/i, "")
}

export function normalizeEnglishLabel(value: string) {
  return removeLeadingListMarker(normalizeHyphen(value).normalize("NFKC"))
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[_/\\|]+/g, " ")
    .replace(/[^a-z0-9\s'-]/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim()
}

function isIpaLikeText(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (/^[/[].*[/\]]$/.test(trimmed)) return true
  if (/^[\s/[\]().,;:'ˈˌɑɒæʌəɜɪiʊuɔeɡŋθðʃʒʧʤrlmnfvpbtdkszwhj-]+$/i.test(trimmed)) {
    return true
  }
  return /^[/[].*[/\]]$/.test(trimmed) && !/[a-z]{3,}/i.test(trimmed)
}

export function isIgnorableOcrText(value: string) {
  const normalized = normalizeEnglishLabel(value)
  if (!normalized) return true
  if (isIpaLikeText(value)) return true
  if (!/[a-z]/i.test(normalized)) return true
  if (/^\d{1,2}:\d{2}(\s?[ap]m)?$/i.test(normalized)) return true
  if (/^[a-z]{1,3}\s?\d{2,5}$/i.test(normalized)) return true
  if (/^(am|pm|no|date|time|seat|row|class|from|to)$/i.test(normalized)) {
    return true
  }
  return false
}

export function unionPixelBoxes(items: Array<{ box: PixelBox }>): PixelBox {
  const x1 = Math.min(...items.map((item) => item.box.x))
  const y1 = Math.min(...items.map((item) => item.box.y))
  const x2 = Math.max(...items.map((item) => item.box.x + item.box.w))
  const y2 = Math.max(...items.map((item) => item.box.y + item.box.h))
  return {
    x: x1,
    y: y1,
    w: Math.max(0, x2 - x1),
    h: Math.max(0, y2 - y1),
  }
}

function getOcrText(items: VocabularyCardOcrItem[]) {
  return items.map((item) => item.text).join(" ").trim()
}

function levenshtein(left: string, right: string) {
  const a = Array.from(left)
  const b = Array.from(right)
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index)
  const curr = Array.from({ length: b.length + 1 }, () => 0)

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      curr[j] = Math.min(
        prev[j]! + 1,
        curr[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j]!
    }
  }

  return prev[b.length] ?? 0
}

function findApproximateExpected(
  normalizedOcr: string,
  expectedWords: Array<WordItem & { normalizedEn: string }>,
) {
  if (!normalizedOcr || normalizedOcr.length < 4) return null

  const candidates = expectedWords
    .map((word) => {
      const distance = levenshtein(normalizedOcr, word.normalizedEn)
      const maxLength = Math.max(normalizedOcr.length, word.normalizedEn.length)
      const similarity = maxLength > 0 ? 1 - distance / maxLength : 0
      return { word, distance, similarity }
    })
    .filter(
      (candidate) =>
        candidate.similarity >= 0.78 &&
        candidate.distance <= Math.max(1, Math.ceil(candidate.word.normalizedEn.length * 0.25)),
    )
    .sort((left, right) => right.similarity - left.similarity)

  return candidates[0]?.word ?? null
}

function getExpectedWords(expectedWords: WordItem[]) {
  const seen = new Set<string>()
  return expectedWords
    .map((word) => ({
      ...word,
      en: word.en.trim(),
      normalizedEn: normalizeEnglishLabel(word.en),
    }))
    .filter((word) => {
      if (!word.en || !word.normalizedEn || seen.has(word.normalizedEn)) {
        return false
      }
      seen.add(word.normalizedEn)
      return true
    })
}

export function buildRuleVocabularyCardOcrMatch(input: {
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
}): VocabularyCardOcrMatchResult {
  const expectedWords = getExpectedWords(input.expectedWords)
  const expectedByNormalized = new Map(
    expectedWords.map((word) => [word.normalizedEn, word]),
  )
  const matchedExpected = new Set<string>()
  const usedOcrIds = new Set<string>()
  const items: VocabularyCardMatchedItem[] = []
  const extraWords: VocabularyCardExtraWordItem[] = []

  for (const ocrItem of input.ocrItems) {
    const normalized = normalizeEnglishLabel(ocrItem.text)
    const exact = expectedByNormalized.get(normalized)
    const approximate = exact ? null : findApproximateExpected(normalized, expectedWords)
    const expected = exact ?? approximate

    if (expected && !matchedExpected.has(expected.normalizedEn)) {
      const status = exact ? 1 : 2
      items.push({
        status,
        expectedEn: expected.en,
        ocrText: ocrItem.text,
        correctedEn: expected.en,
        ocrIds: [ocrItem.id],
        box: ocrItem.box,
        confidence: exact ? ocrItem.score : Math.min(ocrItem.score, 0.78),
        reason: exact ? "规则精确匹配目标词" : "规则近似匹配目标词",
      })
      matchedExpected.add(expected.normalizedEn)
      usedOcrIds.add(ocrItem.id)
      continue
    }

    if (!usedOcrIds.has(ocrItem.id) && !isIgnorableOcrText(ocrItem.text)) {
      extraWords.push({
        status: 3,
        ocrText: ocrItem.text,
        ocrIds: [ocrItem.id],
        box: ocrItem.box,
        confidence: ocrItem.score,
        reason: "规则未匹配到目标词表",
      })
      usedOcrIds.add(ocrItem.id)
    }
  }

  const missingWords = expectedWords
    .filter((word) => !matchedExpected.has(word.normalizedEn))
    .map((word) => ({
      expectedEn: word.en,
      reason: "规则匹配没有找到可靠 OCR 文本",
    }))

  return {
    items,
    extraWords,
    missingWords,
    matcher: "rules",
  }
}

export function buildVocabularyCardOcrMatchPrompt(input: {
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
  imageUrl?: string
  mode?: "text" | "vision"
}) {
  const expectedWords = input.expectedWords.map((word) => ({
    en: word.en,
    ipa: word.ipa,
    zh: word.zh,
  }))
  const ocrItems = input.ocrItems.map((item) => ({
    id: item.id,
    text: item.text,
    score: item.score,
    box: item.box,
  }))

  return `# Role: 单词卡片 OCR 校对与热区匹配专家

## Profile
你负责校对一张英文单词卡片图片中的标签文字。图片由之前的生成 prompt 生成，prompt 中明确列出了应该出现的英文单词、音标和中文释义。现在 OCR 已经识别出了若干文字块和坐标，你需要判断这些 OCR 文字块是否对应目标词表，并返回结构化结果。

## Input
1. expectedWords：目标词表，每项包含 en、ipa、zh。
2. ocrItems：OCR 识别结果，每项包含 id、text、box、score。
3. image：${
    input.mode === "vision"
      ? "已随请求提供原图，你可以结合 OCR 坐标查看图片中文字。"
      : input.imageUrl
        ? "已提供 URL，但当前文本模型不能直接看图，只能作为诊断上下文。"
        : "未提供 image；你只能基于 expectedWords 和 ocrItems 判断，不要声称自己看到了图片。"
  }

## Task
请逐个判断 OCR 识别出的英文标签与 expectedWords 的关系：
- 如果 OCR 文字准确对应目标词，标注 status=1。
- 如果 OCR 文字存在拼写错误、大小写错误、符号错误、OCR 误读，但能明确对应某个目标词，标注 status=2，并返回 correctedEn。
- 如果 OCR 文字不是目标词表中的任何单词，标注 status=3。
- 如果 expectedWords 中有目标词没有在 OCR 结果中找到，请放入 missingWords。
- 不要创造坐标。坐标只能来自 ocrItems。
- 不要新增 expectedWords 中不存在的目标词。
- 对短语、连字符、复数、大小写、标点做合理归一化后再判断。
- 忽略纯音标、纯中文、纯数字、时间、表格字段、航班号等明显不是目标英文标签的 OCR 项，除非它们和 expectedWords 明确匹配。
- 如果多个 OCR 块属于同一个标签，合并它们的 id，并返回覆盖它们的 union box。
- confidence 使用 0-1 数值，表达你对匹配关系的信心。

## StatusDefinition
- status=1：识别正确，图片里这个位置就是 expectedWords 中的目标单词。
- status=2：识别文本或图片文字疑似拼写有误，但能明确对应 expectedWords 中的某个目标单词。
- status=3：OCR 识别出一个不属于 expectedWords 的额外英文词或短语。

## OutputFormat
只返回 JSON，不要解释文字，不要使用 Markdown 代码块：

{
  "items": [
    {
      "status": 1,
      "expectedEn": "luggage",
      "ocrText": "luggage",
      "correctedEn": "luggage",
      "ocrIds": ["ocr_001"],
      "box": { "x": 120, "y": 80, "w": 180, "h": 64 },
      "confidence": 0.95,
      "reason": "识别文本与目标词一致"
    }
  ],
  "extraWords": [
    {
      "status": 3,
      "ocrText": "airportt",
      "ocrIds": ["ocr_009"],
      "box": { "x": 900, "y": 500, "w": 140, "h": 48 },
      "confidence": 0.8,
      "reason": "目标词表中不存在该词"
    }
  ],
  "missingWords": [
    {
      "expectedEn": "passport",
      "reason": "没有找到可靠 OCR 匹配"
    }
  ]
}

## expectedWords
${JSON.stringify(expectedWords, null, 2)}

## ocrItems
${JSON.stringify(ocrItems, null, 2)}`
}

function isVisionMatcherEnabled() {
  return process.env.VOCAB_CARD_OCR_VISION_ENABLED?.trim().toLowerCase() === "true"
}

function getVisionMatcherModel() {
  return (
    process.env.VOCAB_CARD_OCR_VISION_MODEL?.trim() ||
    process.env.ITHNIK_VISION_MODEL?.trim() ||
    null
  )
}

function getVisionLowConfidenceThreshold() {
  const parsed = Number.parseFloat(
    process.env.VOCAB_CARD_OCR_VISION_LOW_CONFIDENCE_THRESHOLD ?? "",
  )
  return Number.isFinite(parsed) && parsed > 0 && parsed < 1 ? parsed : 0.82
}

function shouldUseVisionMatcher(input: {
  imageUrl?: string
  ruleResult: VocabularyCardOcrMatchResult
  ocrItems: VocabularyCardOcrItem[]
}) {
  if (!input.imageUrl || !isVisionMatcherEnabled() || !getVisionMatcherModel()) {
    return false
  }

  const threshold = getVisionLowConfidenceThreshold()
  return (
    input.ruleResult.items.some(
      (item) => item.status === 2 || item.confidence < threshold,
    ) ||
    input.ruleResult.extraWords.length > 0 ||
    input.ruleResult.missingWords.length > 0 ||
    input.ocrItems.some((item) => item.score < threshold)
  )
}

async function getImageDataUrl(imageUrl: string) {
  const asset = await resolveImageAsset(imageUrl)
  return `data:${asset.mediaType};base64,${asset.buffer.toString("base64")}`
}

function sanitizeModelOutput(input: {
  parsed: z.infer<typeof modelOutputSchema>
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
}): Omit<VocabularyCardOcrMatchResult, "matcher" | "requestId" | "warnings"> {
  const expectedWords = getExpectedWords(input.expectedWords)
  const expectedByNormalized = new Map(
    expectedWords.map((word) => [word.normalizedEn, word]),
  )
  const ocrById = new Map(input.ocrItems.map((item) => [item.id, item]))
  const usedExpected = new Set<string>()
  const usedOcrIds = new Set<string>()
  const warnings: string[] = []

  const modelItems = [...input.parsed.items].sort((left, right) => {
    const leftStatusRank = left.status === 1 ? 1 : 0
    const rightStatusRank = right.status === 1 ? 1 : 0
    if (leftStatusRank !== rightStatusRank) return rightStatusRank - leftStatusRank
    return (right.confidence ?? 0) - (left.confidence ?? 0)
  })

  const items: VocabularyCardMatchedItem[] = []
  for (const item of modelItems) {
    const expected = expectedByNormalized.get(normalizeEnglishLabel(item.expectedEn))
    if (!expected) {
      warnings.push(`模型返回了不存在的目标词: ${item.expectedEn}`)
      continue
    }
    if (usedExpected.has(expected.normalizedEn)) {
      warnings.push(`模型重复匹配目标词: ${expected.en}`)
      continue
    }

    const ocrItems = item.ocrIds
      .map((id) => ocrById.get(id))
      .filter((ocrItem): ocrItem is VocabularyCardOcrItem => Boolean(ocrItem))
      .filter((ocrItem) => !usedOcrIds.has(ocrItem.id))

    if (!ocrItems.length) {
      warnings.push(`模型为 ${expected.en} 返回的 OCR id 无效或重复`)
      continue
    }

    const rawBox = unionPixelBoxes(ocrItems)
    const correctedEn = normalizeEnglishLabel(item.correctedEn ?? expected.en)
      ? expected.en
      : expected.en

    items.push({
      status: item.status,
      expectedEn: expected.en,
      ocrText: getOcrText(ocrItems) || item.ocrText || "",
      correctedEn,
      ocrIds: ocrItems.map((ocrItem) => ocrItem.id),
      box: rawBox,
      confidence: clampConfidence(item.confidence, item.status === 1 ? 0.9 : 0.75),
      reason: item.reason,
    })
    usedExpected.add(expected.normalizedEn)
    for (const ocrItem of ocrItems) {
      usedOcrIds.add(ocrItem.id)
    }
  }

  const extraWords: VocabularyCardExtraWordItem[] = []
  for (const item of input.parsed.extraWords) {
    const ocrItems = item.ocrIds
      .map((id) => ocrById.get(id))
      .filter((ocrItem): ocrItem is VocabularyCardOcrItem => Boolean(ocrItem))
      .filter((ocrItem) => !usedOcrIds.has(ocrItem.id))
      .filter((ocrItem) => !isIgnorableOcrText(ocrItem.text))

    if (!ocrItems.length) continue

    extraWords.push({
      status: 3,
      ocrText: getOcrText(ocrItems) || item.ocrText || "",
      ocrIds: ocrItems.map((ocrItem) => ocrItem.id),
      box: unionPixelBoxes(ocrItems),
      confidence: clampConfidence(item.confidence, 0.65),
      reason: item.reason,
    })
    for (const ocrItem of ocrItems) {
      usedOcrIds.add(ocrItem.id)
    }
  }

  const modelMissing = new Set(
    input.parsed.missingWords
      .map((item) => normalizeEnglishLabel(item.expectedEn))
      .filter((value) => expectedByNormalized.has(value)),
  )
  const missingWords = expectedWords
    .filter((word) => !usedExpected.has(word.normalizedEn))
    .map((word) => ({
      expectedEn: word.en,
      reason: modelMissing.has(word.normalizedEn)
        ? input.parsed.missingWords.find(
            (item) =>
              normalizeEnglishLabel(item.expectedEn) === word.normalizedEn,
          )?.reason ?? "模型判断没有找到可靠 OCR 匹配"
        : "模型结果中没有该目标词的可靠匹配",
    }))

  return {
    items,
    extraWords,
    missingWords,
  }
}

async function runTextMatcher(input: {
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
  imageUrl?: string
}) {
  const prompt = buildVocabularyCardOcrMatchPrompt(input)
  const response = await createIthnikChatCompletion({
    model: getIthnikTextModel(),
    gateway: "text",
    timeoutMs: Math.min(getIthnikTextTimeoutMs(), 60_000),
    temperature: 0,
    maxTokens: 1800,
    messages: [
      {
        role: "system",
        content: "你只返回严格 JSON，不返回 Markdown 和解释文字。",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  })
  const text = extractAssistantText(response.data)
  const json = text ? extractJsonObject(text) : null
  const parsed = modelOutputSchema.parse(json)
  return {
    ...sanitizeModelOutput({
      parsed,
      expectedWords: input.expectedWords,
      ocrItems: input.ocrItems,
    }),
    requestId: response.requestId,
  }
}

async function runVisionMatcher(input: {
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
  imageUrl: string
}) {
  const model = getVisionMatcherModel()
  if (!model) {
    throw new Error("缺少 VOCAB_CARD_OCR_VISION_MODEL")
  }

  const prompt = buildVocabularyCardOcrMatchPrompt({
    ...input,
    mode: "vision",
  })
  const imageDataUrl = await getImageDataUrl(input.imageUrl)
  const response = await createIthnikChatCompletion({
    model,
    gateway: "image",
    imageProvider: "openai",
    timeoutMs: 90_000,
    temperature: 0,
    maxTokens: 1800,
    messages: [
      {
        role: "system",
        content: "你只返回严格 JSON，不返回 Markdown 和解释文字。",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: prompt,
          },
          {
            type: "image_url",
            image_url: {
              url: imageDataUrl,
            },
          },
        ],
      },
    ],
  })
  const text = extractAssistantText(response.data)
  const json = text ? extractJsonObject(text) : null
  const parsed = modelOutputSchema.parse(json)
  return {
    ...sanitizeModelOutput({
      parsed,
      expectedWords: input.expectedWords,
      ocrItems: input.ocrItems,
    }),
    requestId: response.requestId,
  }
}

export async function matchVocabularyCardOcr(input: {
  expectedWords: WordItem[]
  ocrItems: VocabularyCardOcrItem[]
  imageUrl?: string
}): Promise<VocabularyCardOcrMatchResult> {
  const ruleResult = buildRuleVocabularyCardOcrMatch(input)
  const warnings: string[] = []
  let baseMatcher: "llm" | "rules" = "rules"
  let baseResult: Omit<
    VocabularyCardOcrMatchResult,
    "matcher" | "warnings"
  > = ruleResult

  try {
    baseResult = await runTextMatcher(input)
    baseMatcher = "llm"
  } catch (error) {
    console.warn("[interactive-map] OCR matcher fallback to rules:", {
      error: error instanceof Error ? error.message : String(error),
    })
    warnings.push(
      `模型校对失败，已使用规则匹配: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  if (
    input.imageUrl &&
    shouldUseVisionMatcher({
      imageUrl: input.imageUrl,
      ruleResult,
      ocrItems: input.ocrItems,
    })
  ) {
    try {
      const visionResult = await runVisionMatcher({
        expectedWords: input.expectedWords,
        ocrItems: input.ocrItems,
        imageUrl: input.imageUrl,
      })
      return {
        ...visionResult,
        matcher: baseMatcher === "llm" ? "llm_and_vision" : "rules_and_vision",
        warnings,
      }
    } catch (error) {
      console.warn("[interactive-map] OCR vision matcher failed:", {
        error: error instanceof Error ? error.message : String(error),
      })
      warnings.push(
        `vision 校对失败，保留${baseMatcher === "llm" ? "文本模型" : "规则"}结果: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }

  return {
    ...baseResult,
    matcher: baseMatcher,
    warnings,
  }
}
