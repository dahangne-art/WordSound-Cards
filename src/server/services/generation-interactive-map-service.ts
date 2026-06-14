import "server-only"

import { and, asc, eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { generationRecords } from "@/src/server/db/schema"
import {
  matchVocabularyCardOcr,
  unionPixelBoxes,
} from "@/src/server/integrations/ai/vocab-card-ocr-match"
import {
  detectCardBubbleBoxes,
  isCardBubbleDetectionEnabled,
} from "@/src/server/integrations/ocr/card-bubble-detector"
import {
  getPaddleOcrMinScore,
  isPaddleOcrEnabled,
  runPaddleOcrForCard,
  type PaddleOcrItem,
} from "@/src/server/integrations/ocr/paddleocr-card"
import { nowIso } from "@/src/server/utils/time"
import { normalizeGenerationType } from "@/types/generator"
import type {
  ExpandedScene,
  GenerationInteractiveExtraWordPayload,
  GenerationInteractiveMapPayload,
  GenerationInteractiveMissingWordPayload,
  GenerationInteractiveWordPayload,
  GenerationType,
  NormalizedBox,
  PixelBox,
  WordItem,
} from "@/types/generator"

type GenerationRecordRow = typeof generationRecords.$inferSelect

const HOTSPOT_SCALE_X = 1.9
const HOTSPOT_SCALE_Y = 2.4
const HOTSPOT_MIN_W = 0.055
const HOTSPOT_MIN_H = 0.045
const HOTSPOT_MAX_W = 0.35
const HOTSPOT_MAX_H = 0.22
const MAX_BUBBLE_IMAGE_AREA_RATIO = 0.08
const MAX_BUBBLE_TO_OCR_AREA_RATIO = 48
const INTERACTIVE_MAP_BUILD_RETRY_DELAYS_MS = [0, 30_000, 120_000] as const
const INTERACTIVE_MAP_PROCESSING_STALE_MS = 10 * 60 * 1000
const INTERACTIVE_MAP_FAILED_RETRY_COOLDOWN_MS = 10 * 60 * 1000
const DEFAULT_INTERACTIVE_MAP_BACKFILL_LIMIT = 2
const DEFAULT_INTERACTIVE_MAP_BACKFILL_SCAN_LIMIT = 40
const activeInteractiveMapBuildRecordIds = new Set<number>()

type InteractiveMapBuildCandidate = {
  id: number
  status: string
  imageUrl: string | null
  generationType?: GenerationType | string | null
  interactiveMap: GenerationInteractiveMapPayload | null
  updatedAt: string
}

function readExpectedWords(expandResult: unknown): WordItem[] {
  if (!expandResult || typeof expandResult !== "object") return []
  const words = (expandResult as Partial<ExpandedScene>).words
  if (!Array.isArray(words)) return []

  return words
    .map((word) => ({
      en: typeof word?.en === "string" ? word.en.trim() : "",
      ipa: typeof word?.ipa === "string" ? word.ipa.trim() : "",
      zh: typeof word?.zh === "string" ? word.zh.trim() : "",
    }))
    .filter((word) => word.en)
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function getGenerationInteractiveMapStatus(
  input: GenerationInteractiveMapPayload | null,
) {
  if (!input || typeof input !== "object") return "none" as const
  if (
    input.status === "processing" ||
    input.status === "success" ||
    input.status === "partial" ||
    input.status === "failed" ||
    input.status === "skipped"
  ) {
    return input.status
  }
  return "none" as const
}

export function hasPlayableGenerationInteractiveMap(
  input: GenerationInteractiveMapPayload | null,
) {
  return Boolean(input?.words?.length)
}

export function hasCompleteGenerationInteractiveMap(
  input: GenerationInteractiveMapPayload | null,
) {
  if (!input?.words?.length) return false

  const missingCount =
    input.missingWords?.length ?? input.diagnostics?.missingCount ?? 0
  return missingCount === 0
}

export function isGenerationInteractiveMapProcessingStale(updatedAt: string) {
  const updatedMs = Date.parse(updatedAt)
  return (
    !Number.isFinite(updatedMs) ||
    Date.now() - updatedMs > INTERACTIVE_MAP_PROCESSING_STALE_MS
  )
}

function isGenerationInteractiveMapRetryCoolingDown(updatedAt: string) {
  const updatedMs = Date.parse(updatedAt)
  return (
    Number.isFinite(updatedMs) &&
    Date.now() - updatedMs < INTERACTIVE_MAP_FAILED_RETRY_COOLDOWN_MS
  )
}

export function shouldQueueGenerationInteractiveMapBuild(
  row: Omit<InteractiveMapBuildCandidate, "id">,
) {
  if (normalizeGenerationType(row.generationType) !== "vocab_card") return false
  if (row.status !== "success" || !row.imageUrl) return false
  if (hasCompleteGenerationInteractiveMap(row.interactiveMap)) return false

  const mapStatus = getGenerationInteractiveMapStatus(row.interactiveMap)
  if (mapStatus === "processing") {
    return isGenerationInteractiveMapProcessingStale(row.updatedAt)
  }
  if (
    (mapStatus === "failed" ||
      mapStatus === "skipped" ||
      mapStatus === "partial") &&
    isGenerationInteractiveMapRetryCoolingDown(row.updatedAt)
  ) {
    return false
  }

  return (
    mapStatus === "none" ||
    mapStatus === "failed" ||
    mapStatus === "skipped" ||
    mapStatus === "partial" ||
    mapStatus === "success"
  )
}

export function collectGenerationInteractiveMapBuildRecordIds(
  rows: InteractiveMapBuildCandidate[],
  options?: {
    limit?: number
  },
) {
  const limit = Math.max(
    0,
    options?.limit ?? DEFAULT_INTERACTIVE_MAP_BACKFILL_LIMIT,
  )
  if (!limit) return []

  const ids: number[] = []
  const seen = new Set<number>()
  for (const row of rows) {
    if (seen.has(row.id)) continue
    if (!shouldQueueGenerationInteractiveMapBuild(row)) continue

    seen.add(row.id)
    ids.push(row.id)
    if (ids.length >= limit) break
  }

  return ids
}

function roundCoord(value: number) {
  return Number(Math.max(0, Math.min(1, value)).toFixed(6))
}

function roundPixel(value: number) {
  return Number(Math.max(0, value).toFixed(2))
}

function clampNormalizedBox(box: NormalizedBox): NormalizedBox {
  const w = Math.max(0, Math.min(1, box.w))
  const h = Math.max(0, Math.min(1, box.h))
  const x = Math.max(0, Math.min(1 - w, box.x))
  const y = Math.max(0, Math.min(1 - h, box.y))
  return {
    x: roundCoord(x),
    y: roundCoord(y),
    w: roundCoord(w),
    h: roundCoord(h),
  }
}

function normalizePixelBox(
  box: PixelBox,
  imageWidth: number,
  imageHeight: number,
): NormalizedBox {
  if (imageWidth <= 0 || imageHeight <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 }
  }

  return clampNormalizedBox({
    x: box.x / imageWidth,
    y: box.y / imageHeight,
    w: box.w / imageWidth,
    h: box.h / imageHeight,
  })
}

function expandHotspotBox(box: NormalizedBox): NormalizedBox {
  const centerX = box.x + box.w / 2
  const centerY = box.y + box.h / 2
  const nextW = Math.min(
    Math.max(box.w * HOTSPOT_SCALE_X, HOTSPOT_MIN_W),
    HOTSPOT_MAX_W,
  )
  const nextH = Math.min(
    Math.max(box.h * HOTSPOT_SCALE_Y, HOTSPOT_MIN_H),
    HOTSPOT_MAX_H,
  )

  return clampNormalizedBox({
    x: centerX - nextW / 2,
    y: centerY - nextH / 2,
    w: nextW,
    h: nextH,
  })
}

function cleanPixelBox(box: PixelBox): PixelBox {
  return {
    x: roundPixel(box.x),
    y: roundPixel(box.y),
    w: roundPixel(box.w),
    h: roundPixel(box.h),
  }
}

function isUsableBubbleBox(input: {
  bubble: PixelBox
  ocrBox: PixelBox
  imageWidth: number
  imageHeight: number
}) {
  const imageArea = Math.max(1, input.imageWidth * input.imageHeight)
  const ocrArea = Math.max(1, input.ocrBox.w * input.ocrBox.h)
  const bubbleArea = input.bubble.w * input.bubble.h
  const ocrCenterX = input.ocrBox.x + input.ocrBox.w / 2
  const ocrCenterY = input.ocrBox.y + input.ocrBox.h / 2

  if (bubbleArea <= 0) return false
  if (bubbleArea / imageArea > MAX_BUBBLE_IMAGE_AREA_RATIO) return false
  if (bubbleArea / ocrArea > MAX_BUBBLE_TO_OCR_AREA_RATIO) return false
  if (input.bubble.w < input.ocrBox.w * 0.8) return false
  if (input.bubble.h < input.ocrBox.h * 0.8) return false

  return (
    ocrCenterX >= input.bubble.x &&
    ocrCenterX <= input.bubble.x + input.bubble.w &&
    ocrCenterY >= input.bubble.y &&
    ocrCenterY <= input.bubble.y + input.bubble.h
  )
}

export function getYoudaoDictVoiceUrl(word: string, type: 1 | 2 = 2) {
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(
    word,
  )}&type=${type}`
}

export function getPronunciationProxyUrl(word: string, type: "uk" | "us" = "us") {
  return `/api/pronunciation?word=${encodeURIComponent(word)}&type=${type}`
}

function buildSkippedInteractiveMap(input: {
  reason: string
  warnings?: string[]
}): GenerationInteractiveMapPayload {
  return {
    version: 1,
    status: "skipped",
    imageWidth: 0,
    imageHeight: 0,
    source: {
      ocr: "none",
      ocrVersion: null,
      matcher: "none",
      matchedAt: nowIso(),
    },
    words: [],
    extraWords: [],
    missingWords: [],
    diagnostics: {
      ocrItemCount: 0,
      matchedCount: 0,
      extraCount: 0,
      missingCount: 0,
      warnings: [input.reason, ...(input.warnings ?? [])],
    },
  }
}

function buildFailedInteractiveMap(input: {
  error: unknown
}): GenerationInteractiveMapPayload {
  return {
    version: 1,
    status: "failed",
    imageWidth: 0,
    imageHeight: 0,
    source: {
      ocr: "paddleocr",
      ocrVersion: null,
      matcher: "none",
      matchedAt: nowIso(),
    },
    words: [],
    extraWords: [],
    missingWords: [],
    diagnostics: {
      ocrItemCount: 0,
      matchedCount: 0,
      extraCount: 0,
      missingCount: 0,
      errorMessage:
        input.error instanceof Error ? input.error.message : String(input.error),
    },
  }
}

function buildProcessingInteractiveMap(): GenerationInteractiveMapPayload {
  return {
    version: 1,
    status: "processing",
    imageWidth: 0,
    imageHeight: 0,
    source: {
      ocr: "none",
      ocrVersion: null,
      matcher: "none",
      matchedAt: nowIso(),
    },
    words: [],
    extraWords: [],
    missingWords: [],
    diagnostics: {
      ocrItemCount: 0,
      matchedCount: 0,
      extraCount: 0,
      missingCount: 0,
      warnings: ["interactive map build started"],
    },
  }
}

function buildRetryScheduledInteractiveMap(input: {
  lastMap: GenerationInteractiveMapPayload | null
}): GenerationInteractiveMapPayload {
  return {
    version: 1,
    status: "processing",
    imageWidth: input.lastMap?.imageWidth ?? 0,
    imageHeight: input.lastMap?.imageHeight ?? 0,
    source: {
      ocr: input.lastMap?.source.ocr ?? "none",
      ocrVersion: input.lastMap?.source.ocrVersion ?? null,
      matcher: input.lastMap?.source.matcher ?? "none",
      matchedAt: nowIso(),
      requestId: input.lastMap?.source.requestId ?? null,
    },
    words: [],
    extraWords: [],
    missingWords: [],
    diagnostics: {
      ocrItemCount: input.lastMap?.diagnostics?.ocrItemCount ?? 0,
      matchedCount: input.lastMap?.diagnostics?.matchedCount ?? 0,
      extraCount: input.lastMap?.diagnostics?.extraCount ?? 0,
      missingCount: input.lastMap?.diagnostics?.missingCount ?? 0,
      errorMessage: input.lastMap?.diagnostics?.errorMessage,
      warnings: [
        "interactive map retry scheduled",
        ...(input.lastMap?.diagnostics?.warnings ?? []),
      ],
    },
  }
}

function toMatchOcrItems(items: PaddleOcrItem[]) {
  return items
    .map((item) => ({
      id: item.id,
      text: item.text.trim(),
      score: item.score,
      box: {
        x: item.box.x,
        y: item.box.y,
        w: item.box.w,
        h: item.box.h,
      },
    }))
    .filter((item) => item.text)
}

function findExpectedWord(expectedWords: WordItem[], expectedEn: string) {
  const normalized = expectedEn.trim().toLowerCase()
  return (
    expectedWords.find((word) => word.en.trim().toLowerCase() === normalized) ??
    expectedWords.find(
      (word) => word.en.trim().toLowerCase() === expectedEn.trim().toLowerCase(),
    )
  )
}

function buildWordPayload(input: {
  item: Awaited<ReturnType<typeof matchVocabularyCardOcr>>["items"][number]
  expectedWords: WordItem[]
  imageWidth: number
  imageHeight: number
  bubbleBoxesByOcrId?: Map<string, PixelBox>
}): GenerationInteractiveWordPayload | null {
  const expected = findExpectedWord(input.expectedWords, input.item.expectedEn)
  if (!expected) return null

  const rawBox = cleanPixelBox(input.item.box)
  const box = normalizePixelBox(rawBox, input.imageWidth, input.imageHeight)
  const bubbleBoxes =
    input.bubbleBoxesByOcrId && input.item.ocrIds.length
      ? input.item.ocrIds
          .map((id) => input.bubbleBoxesByOcrId?.get(id))
          .filter((item): item is PixelBox => Boolean(item))
          .filter((bubble) =>
            isUsableBubbleBox({
              bubble,
              ocrBox: rawBox,
              imageWidth: input.imageWidth,
              imageHeight: input.imageHeight,
            }),
          )
      : []
  const hotspotSourceBox = bubbleBoxes.length
    ? normalizePixelBox(
        cleanPixelBox(unionPixelBoxes(bubbleBoxes.map((bubble) => ({ box: bubble })))),
        input.imageWidth,
        input.imageHeight,
      )
    : expandHotspotBox(box)
  const correctedEn =
    input.item.status === 2
      ? input.item.correctedEn || expected.en
      : expected.en

  return {
    expectedEn: expected.en,
    ocrText: input.item.ocrText,
    status: input.item.status,
    correctedEn,
    ipa: expected.ipa,
    zh: expected.zh,
    box,
    hotspotBox: hotspotSourceBox,
    rawBox,
    ocrIds: input.item.ocrIds,
    confidence: input.item.confidence,
    audioUrl: getPronunciationProxyUrl(correctedEn),
    reason: input.item.reason,
  }
}

function buildExtraWordPayload(input: {
  item: Awaited<ReturnType<typeof matchVocabularyCardOcr>>["extraWords"][number]
  imageWidth: number
  imageHeight: number
}): GenerationInteractiveExtraWordPayload {
  const rawBox = cleanPixelBox(input.item.box)
  const box = normalizePixelBox(rawBox, input.imageWidth, input.imageHeight)

  return {
    status: 3,
    ocrText: input.item.ocrText,
    box,
    hotspotBox: expandHotspotBox(box),
    rawBox,
    ocrIds: input.item.ocrIds,
    confidence: input.item.confidence,
    reason: input.item.reason,
  }
}

function buildMissingWordPayload(input: {
  item: Awaited<ReturnType<typeof matchVocabularyCardOcr>>["missingWords"][number]
  expectedWords: WordItem[]
}): GenerationInteractiveMissingWordPayload | null {
  const expected = findExpectedWord(input.expectedWords, input.item.expectedEn)
  if (!expected) return null

  return {
    expectedEn: expected.en,
    ipa: expected.ipa,
    zh: expected.zh,
    reason: input.item.reason,
  }
}

function getMapStatus(input: {
  words: GenerationInteractiveWordPayload[]
  extraWords: GenerationInteractiveExtraWordPayload[]
  missingWords: GenerationInteractiveMissingWordPayload[]
  warnings?: string[]
}) {
  if (
    !input.warnings?.length &&
    input.words.length > 0 &&
    input.extraWords.length === 0 &&
    input.missingWords.length === 0 &&
    input.words.every((word) => word.status === 1)
  ) {
    return "success" as const
  }

  return "partial" as const
}

function calculateQuality(input: {
  expectedCount: number
  words: GenerationInteractiveWordPayload[]
  extraWords: GenerationInteractiveExtraWordPayload[]
  missingWords: GenerationInteractiveMissingWordPayload[]
  warnings: string[]
}) {
  const correctedCount = input.words.filter((word) => word.status === 2).length
  const matchedRatio =
    input.expectedCount > 0 ? input.words.length / input.expectedCount : 0
  const flags: string[] = []

  if (input.missingWords.length) {
    flags.push(`missing:${input.missingWords.length}`)
  }
  if (correctedCount) {
    flags.push(`corrected:${correctedCount}`)
  }
  if (input.extraWords.length) {
    flags.push(`extra:${input.extraWords.length}`)
  }
  if (matchedRatio < 0.8) {
    flags.push("low_match_ratio")
  }
  if (input.warnings.length) {
    flags.push("warnings")
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          input.missingWords.length * 18 -
          correctedCount * 8 -
          input.extraWords.length * 4 -
          input.warnings.length * 3 -
          (matchedRatio < 0.8 ? 12 : 0),
      ),
    ),
  )

  return {
    qualityScore: score,
    qualityFlags: flags,
  }
}

export async function buildGenerationInteractiveMap(input: {
  generationNo: string
  imageUrl: string
  expectedWords: WordItem[]
}): Promise<GenerationInteractiveMapPayload> {
  if (!isPaddleOcrEnabled()) {
    return buildSkippedInteractiveMap({
      reason: "PaddleOCR disabled",
    })
  }

  if (!input.expectedWords.length) {
    return buildSkippedInteractiveMap({
      reason: "expandResult.words is empty",
    })
  }

  console.info("[interactive-map] OCR started:", {
    generationNo: input.generationNo,
  })
  const startedAt = Date.now()
  const ocr = await runPaddleOcrForCard({
    imageUrl: input.imageUrl,
    generationNo: input.generationNo,
    minScore: getPaddleOcrMinScore(),
  })
  const ocrItems = toMatchOcrItems(ocr.items)
  console.info("[interactive-map] OCR completed:", {
    generationNo: input.generationNo,
    itemCount: ocrItems.length,
    durationMs: Date.now() - startedAt,
  })

  const warnings: string[] = []
  let bubbleCount = 0
  let bubbleMatchedCount = 0
  const bubbleBoxesByOcrId = new Map<string, PixelBox>()
  if (isCardBubbleDetectionEnabled() && ocrItems.length > 0) {
    try {
      const bubbles = await detectCardBubbleBoxes({
        imageUrl: input.imageUrl,
        generationNo: input.generationNo,
        ocrItems,
      })
      bubbleCount = bubbles.bubbleCount
      bubbleMatchedCount = bubbles.matchedCount
      for (const item of bubbles.items) {
        bubbleBoxesByOcrId.set(item.ocrId, item.box)
      }
    } catch (error) {
      warnings.push(
        `白色气泡框检测失败，已回退到 OCR 放大框: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }

  const match = await matchVocabularyCardOcr({
    expectedWords: input.expectedWords,
    ocrItems,
    imageUrl: input.imageUrl,
  })

  const words = match.items
    .map((item) =>
      buildWordPayload({
        item,
        expectedWords: input.expectedWords,
        imageWidth: ocr.imageWidth,
        imageHeight: ocr.imageHeight,
        bubbleBoxesByOcrId,
      }),
    )
    .filter((item): item is GenerationInteractiveWordPayload => Boolean(item))

  const extraWords = match.extraWords.map((item) =>
    buildExtraWordPayload({
      item,
      imageWidth: ocr.imageWidth,
      imageHeight: ocr.imageHeight,
    }),
  )
  const missingWords = match.missingWords
    .map((item) =>
      buildMissingWordPayload({
        item,
        expectedWords: input.expectedWords,
      }),
    )
    .filter((item): item is GenerationInteractiveMissingWordPayload =>
      Boolean(item),
    )
  warnings.push(...(match.warnings ?? []))
  const quality = calculateQuality({
    expectedCount: input.expectedWords.length,
    words,
    extraWords,
    missingWords,
    warnings,
  })

  console.info("[interactive-map] OCR match completed:", {
    generationNo: input.generationNo,
    matcher: match.matcher,
    matchedCount: words.length,
    extraCount: extraWords.length,
    missingCount: missingWords.length,
  })

  return {
    version: 1,
    status: getMapStatus({ words, extraWords, missingWords, warnings }),
    imageWidth: ocr.imageWidth,
    imageHeight: ocr.imageHeight,
    source: {
      ocr: "paddleocr",
      ocrVersion: ocr.ocrVersion,
      matcher: match.matcher,
      matchedAt: nowIso(),
      requestId: match.requestId ?? null,
    },
    words,
    extraWords,
    missingWords,
    diagnostics: {
      ocrItemCount: ocrItems.length,
      matchedCount: words.length,
      extraCount: extraWords.length,
      missingCount: missingWords.length,
      qualityScore: quality.qualityScore,
      qualityFlags: quality.qualityFlags,
      bubbleCount,
      bubbleMatchedCount,
      visionUsed: match.matcher.includes("vision"),
      ...(warnings.length ? { warnings } : {}),
    },
  }
}

async function saveInteractiveMap(
  recordId: number,
  interactiveMap: GenerationInteractiveMapPayload,
) {
  await db
    .update(generationRecords)
    .set({
      interactiveMap,
      updatedAt: nowIso(),
    })
    .where(eq(generationRecords.id, recordId))
}

export async function buildAndSaveGenerationInteractiveMap(recordId: number) {
  const [record] = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.id, recordId))
    .limit(1)

  if (!record) {
    throw new Error("生成记录不存在")
  }

  const buildInput = buildInteractiveMapInput(record)
  if (buildInput) {
    await saveInteractiveMap(record.id, buildProcessingInteractiveMap())
  }

  let interactiveMap: GenerationInteractiveMapPayload
  try {
    interactiveMap = buildInput
      ? await buildGenerationInteractiveMap(buildInput)
      : buildSkippedInteractiveMap({
          reason: getSkipReason(record),
        })
  } catch (error) {
    console.warn("[interactive-map] build failed:", {
      generationNo: record.generationNo,
      error: error instanceof Error ? error.message : String(error),
    })
    interactiveMap = buildFailedInteractiveMap({ error })
  }

  await saveInteractiveMap(record.id, interactiveMap)
  return interactiveMap
}

export async function buildAndSaveGenerationInteractiveMapWithRetry(
  recordId: number,
  options?: {
    generationNo?: string
    retryDelaysMs?: readonly number[]
  },
) {
  const retryDelaysMs =
    options?.retryDelaysMs ?? INTERACTIVE_MAP_BUILD_RETRY_DELAYS_MS
  let lastMap: GenerationInteractiveMapPayload | null = null

  for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
    const delayMs = retryDelaysMs[attempt] ?? 0
    if (delayMs > 0) {
      await sleep(delayMs)
    }

    lastMap = await buildAndSaveGenerationInteractiveMap(recordId)
    if (lastMap.status !== "failed") {
      return lastMap
    }

    console.warn("[interactive-map] build attempt failed:", {
      generationNo: options?.generationNo,
      recordId,
      attempt: attempt + 1,
      maxAttempts: retryDelaysMs.length,
      errorMessage: lastMap.diagnostics?.errorMessage,
    })
  }

  const retryScheduledMap = buildRetryScheduledInteractiveMap({ lastMap })
  await saveInteractiveMap(recordId, retryScheduledMap)
  return retryScheduledMap
}

export async function buildGenerationInteractiveMapsForRecords(
  recordIds: number[],
  options?: {
    retryDelaysMs?: readonly number[]
  },
) {
  const uniqueIds = Array.from(new Set(recordIds)).filter(
    (id) => Number.isFinite(id) && id > 0,
  )

  for (const recordId of uniqueIds) {
    if (activeInteractiveMapBuildRecordIds.has(recordId)) continue
    activeInteractiveMapBuildRecordIds.add(recordId)
    try {
      await buildAndSaveGenerationInteractiveMapWithRetry(recordId, {
        retryDelaysMs: options?.retryDelaysMs,
      })
    } catch (error) {
      console.warn("[interactive-map] queued build failed:", {
        recordId,
        error: error instanceof Error ? error.message : String(error),
      })
    } finally {
      activeInteractiveMapBuildRecordIds.delete(recordId)
    }
  }
}

export async function buildMissingGenerationInteractiveMapsForBatch(
  batchId: number,
  options?: {
    limit?: number
    retryDelaysMs?: readonly number[]
  },
) {
  const rows = await db
    .select({
      id: generationRecords.id,
      status: generationRecords.status,
      imageUrl: generationRecords.imageUrl,
      generationType: generationRecords.generationType,
      interactiveMap: generationRecords.interactiveMap,
      updatedAt: generationRecords.updatedAt,
    })
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.batchId, batchId),
        eq(generationRecords.status, "success"),
      ),
    )
    .orderBy(asc(generationRecords.batchIndex), asc(generationRecords.variantIndex))
    .limit(DEFAULT_INTERACTIVE_MAP_BACKFILL_SCAN_LIMIT)

  const recordIds = collectGenerationInteractiveMapBuildRecordIds(rows, {
    limit: options?.limit,
  })
  await buildGenerationInteractiveMapsForRecords(recordIds, {
    retryDelaysMs: options?.retryDelaysMs,
  })
}

function getSkipReason(record: GenerationRecordRow) {
  if (normalizeGenerationType(record.generationType) !== "vocab_card") {
    return "generation is not a vocab card"
  }
  if (record.status !== "success" && record.status !== "processing") {
    return "generation is not ready"
  }
  if (!record.imageUrl) return "generation imageUrl is empty"
  if (!readExpectedWords(record.expandResult).length) {
    return "expandResult.words is empty"
  }
  return "interactive map input is incomplete"
}

function buildInteractiveMapInput(record: GenerationRecordRow) {
  if (normalizeGenerationType(record.generationType) !== "vocab_card") {
    return null
  }

  const expectedWords = readExpectedWords(record.expandResult)
  if (
    (record.status !== "success" && record.status !== "processing") ||
    !record.imageUrl ||
    !expectedWords.length
  ) {
    return null
  }

  return {
    generationNo: record.generationNo,
    imageUrl: record.imageUrl,
    expectedWords,
  }
}
