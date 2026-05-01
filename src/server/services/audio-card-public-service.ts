import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { generationRecords, users } from "@/src/server/db/schema"
import {
  buildAndSaveGenerationInteractiveMapWithRetry,
  getGenerationInteractiveMapStatus,
  hasCompleteGenerationInteractiveMap,
  isGenerationInteractiveMapProcessingStale,
} from "@/src/server/services/generation-interactive-map-service"
import { ensureUserInviteCode } from "@/src/server/services/invitation-service"
import { nowIso } from "@/src/server/utils/time"
import type {
  GenerationStatus,
  GenerationInteractiveDisplayMapPayload,
  GenerationInteractiveDisplayWordPayload,
  GenerationInteractiveMapPayload,
  NormalizedBox,
  PublicAudioCardInteractiveMapStatus,
  PublicAudioCardPayload,
  WordItem,
} from "@/types/generator"

type PublicAudioCardLookup =
  | { status: "not_found" }
  | {
      status: "ok"
      audioCard: PublicAudioCardPayload
      rebuildInteractiveMap?: {
        generationNo: string
        recordId: number
      }
    }

type PublicAudioCardAssetLookup =
  | { status: "not_found" }
  | { status: "not_ready" }
  | {
      status: "ok"
      record: typeof generationRecords.$inferSelect
      user: typeof users.$inferSelect
    }

const INTERACTIVE_MAP_REBUILD_COOLDOWN_MS = 10 * 60 * 1000

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function sanitizeBox(input: unknown): NormalizedBox | null {
  if (!input || typeof input !== "object") return null

  const value = input as {
    x?: unknown
    y?: unknown
    w?: unknown
    h?: unknown
  }
  const x = Number(value.x)
  const y = Number(value.y)
  const w = Number(value.w)
  const h = Number(value.h)

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w <= 0 ||
    h <= 0
  ) {
    return null
  }

  const safeX = clamp(x, 0, 1)
  const safeY = clamp(y, 0, 1)
  return {
    x: safeX,
    y: safeY,
    w: clamp(w, 0.001, Math.max(1 - safeX, 0.001)),
    h: clamp(h, 0.001, Math.max(1 - safeY, 0.001)),
  }
}

function sanitizeOcrIds(input: unknown, fallback: string) {
  if (!Array.isArray(input)) return [fallback]

  const values = input
    .map((item) => readString(item))
    .filter(Boolean)
    .slice(0, 8)
  return values.length > 0 ? values : [fallback]
}

function buildPronunciationUrl(word: string) {
  return `/api/pronunciation?word=${encodeURIComponent(word)}&type=us`
}

function readExpectedWords(expandResult: unknown): WordItem[] {
  if (!expandResult || typeof expandResult !== "object") return []
  const words = (expandResult as { words?: unknown }).words
  if (!Array.isArray(words)) return []

  return words
    .map((word) => {
      if (!word || typeof word !== "object") return null
      const value = word as Record<string, unknown>
      return {
        en: readString(value.en),
        ipa: readString(value.ipa),
        zh: readString(value.zh),
      }
    })
    .filter((word): word is WordItem => Boolean(word?.en))
}

function sanitizeWord(
  input: unknown,
  index: number,
): GenerationInteractiveDisplayWordPayload | null {
  if (!input || typeof input !== "object") return null

  const value = input as Record<string, unknown>
  const expectedEn = readString(value.expectedEn)
  const correctedEn = readString(value.correctedEn) || expectedEn
  const word = correctedEn || expectedEn
  const hotspotBox = sanitizeBox(value.hotspotBox) ?? sanitizeBox(value.box)

  if (!word || !hotspotBox) return null

  const audioUrl = readString(value.audioUrl)

  return {
    expectedEn: expectedEn || word,
    status: value.status === 2 ? 2 : 1,
    correctedEn: word,
    ipa: readString(value.ipa),
    zh: readString(value.zh),
    hotspotBox,
    ocrIds: sanitizeOcrIds(value.ocrIds, `word-${index}`),
    audioUrl: audioUrl.startsWith("/api/pronunciation")
      ? audioUrl
      : buildPronunciationUrl(word),
  }
}

export function sanitizePublicInteractiveMap(
  input: GenerationInteractiveMapPayload | null,
): GenerationInteractiveDisplayMapPayload | null {
  if (!input || typeof input !== "object") return null

  const imageWidth = Number((input as { imageWidth?: unknown }).imageWidth)
  const imageHeight = Number((input as { imageHeight?: unknown }).imageHeight)
  if (
    !Number.isFinite(imageWidth) ||
    !Number.isFinite(imageHeight) ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return null
  }

  const rawWords = Array.isArray((input as { words?: unknown }).words)
    ? (input as { words: unknown[] }).words
    : []
  const words = rawWords
    .map((word, index) => sanitizeWord(word, index))
    .filter(
      (word): word is GenerationInteractiveDisplayWordPayload => Boolean(word),
    )

  return {
    version: 1,
    status: input.status === "processing" ? undefined : input.status,
    imageWidth,
    imageHeight,
    words,
  }
}

function toPublicAudioCardPayload(row: {
  generationNo: string
  topic: string
  status: GenerationStatus
  inviteCode: string | null
  interactiveMap: GenerationInteractiveMapPayload | null
  interactiveMapStatusOverride?: PublicAudioCardInteractiveMapStatus
}): PublicAudioCardPayload {
  const isReady = row.status === "success"
  const interactiveMapStatus = isReady
    ? row.interactiveMapStatusOverride ??
      getGenerationInteractiveMapStatus(row.interactiveMap)
    : "none"

  return {
    generationNo: row.generationNo,
    status: row.status,
    title: row.topic,
    topic: row.topic,
    imageUrl: isReady
      ? `/api/audio-cards/${encodeURIComponent(row.generationNo)}/asset`
      : null,
    inviteCode: row.inviteCode,
    interactiveMapStatus,
    interactiveMap: isReady
      ? sanitizePublicInteractiveMap(row.interactiveMap)
      : null,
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
      warnings: ["interactive map rebuild queued"],
    },
  }
}

function shouldRebuildInteractiveMap(row: {
  status: string
  imageUrl: string | null
  expandResult: Record<string, unknown> | null
  interactiveMap: GenerationInteractiveMapPayload | null
  updatedAt: string
}) {
  if (row.status !== "success" || !row.imageUrl) return false
  if (!readExpectedWords(row.expandResult).length) return false

  if (hasCompleteGenerationInteractiveMap(row.interactiveMap)) return false

  const mapStatus = getGenerationInteractiveMapStatus(row.interactiveMap)
  if (mapStatus === "processing") {
    return isGenerationInteractiveMapProcessingStale(row.updatedAt)
  }

  if (
    (mapStatus === "failed" ||
      mapStatus === "skipped" ||
      mapStatus === "partial") &&
    Date.now() - Date.parse(row.updatedAt) < INTERACTIVE_MAP_REBUILD_COOLDOWN_MS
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

function toPublicAudioCardStatus(
  status: string,
  hasImageUrl: boolean,
): GenerationStatus {
  if (status === "success" && hasImageUrl) {
    return "success"
  }
  if (status === "failed") {
    return "failed"
  }
  if (status === "queued") {
    return "queued"
  }
  return "processing"
}

export async function getPublicAudioCardByNo(
  generationNo: string,
): Promise<PublicAudioCardLookup> {
  await ensureDatabaseSchema()

  const [row] = await db
    .select({
      id: generationRecords.id,
      generationNo: generationRecords.generationNo,
      userId: generationRecords.userId,
      topic: generationRecords.topic,
      status: generationRecords.status,
      imageUrl: generationRecords.imageUrl,
      expandResult: generationRecords.expandResult,
      interactiveMap: generationRecords.interactiveMap,
      updatedAt: generationRecords.updatedAt,
    })
    .from(generationRecords)
    .where(eq(generationRecords.generationNo, generationNo))
    .limit(1)

  if (!row) {
    return { status: "not_found" }
  }
  const status = toPublicAudioCardStatus(row.status, Boolean(row.imageUrl))
  const rebuildInteractiveMap = shouldRebuildInteractiveMap(row)
    ? {
        generationNo: row.generationNo,
        recordId: row.id,
      }
    : undefined
  const inviteCode = await ensureUserInviteCode(row.userId)

  return {
    status: "ok",
    audioCard: toPublicAudioCardPayload({
      generationNo: row.generationNo,
      topic: row.topic,
      status,
      inviteCode,
      interactiveMap: row.interactiveMap,
      interactiveMapStatusOverride: rebuildInteractiveMap
        ? "processing"
        : undefined,
    }),
    rebuildInteractiveMap,
  }
}

export async function rebuildPublicAudioCardInteractiveMap(input: {
  generationNo: string
  recordId: number
}) {
  const claimed = await db.transaction(async (tx) => {
    const [record] = await tx
      .select({
        id: generationRecords.id,
        interactiveMap: generationRecords.interactiveMap,
        updatedAt: generationRecords.updatedAt,
      })
      .from(generationRecords)
      .where(eq(generationRecords.id, input.recordId))
      .limit(1)
      .for("update")

    if (!record) return false

    const mapStatus = getGenerationInteractiveMapStatus(record.interactiveMap)
    if (hasCompleteGenerationInteractiveMap(record.interactiveMap)) {
      console.info("[audio-card] interactive map rebuild skipped:", {
        generationNo: input.generationNo,
        mapStatus,
      })
      return false
    }

    if (
      mapStatus === "processing" &&
      !isGenerationInteractiveMapProcessingStale(record.updatedAt)
    ) {
      console.info("[audio-card] interactive map rebuild skipped:", {
        generationNo: input.generationNo,
        mapStatus,
      })
      return false
    }

    if (
      (mapStatus === "failed" ||
        mapStatus === "skipped" ||
        mapStatus === "partial") &&
      Date.now() - Date.parse(record.updatedAt) < INTERACTIVE_MAP_REBUILD_COOLDOWN_MS
    ) {
      console.info("[audio-card] interactive map rebuild cooldown:", {
        generationNo: input.generationNo,
        mapStatus,
      })
      return false
    }

    await tx
      .update(generationRecords)
      .set({
        interactiveMap: buildProcessingInteractiveMap(),
        updatedAt: nowIso(),
      })
      .where(eq(generationRecords.id, input.recordId))

    return true
  })

  if (!claimed) return

  console.info("[audio-card] interactive map rebuild started:", {
    generationNo: input.generationNo,
  })

  await buildAndSaveGenerationInteractiveMapWithRetry(input.recordId, {
    generationNo: input.generationNo,
  })
}

export async function getPublicAudioCardAssetContext(
  generationNo: string,
): Promise<PublicAudioCardAssetLookup> {
  await ensureDatabaseSchema()

  const [record] = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.generationNo, generationNo))
    .limit(1)

  if (!record) {
    return { status: "not_found" }
  }
  if (record.status !== "success" || !record.imageUrl) {
    return { status: "not_ready" }
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, record.userId))
    .limit(1)

  if (!user) {
    return { status: "not_found" }
  }

  return {
    status: "ok",
    record,
    user,
  }
}
