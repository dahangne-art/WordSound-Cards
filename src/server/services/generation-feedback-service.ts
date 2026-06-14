import "server-only"

import crypto from "node:crypto"

import { and, asc, count, desc, eq, inArray, like, sql, type SQL } from "drizzle-orm"

import { DEFAULT_IMAGE_ASPECT_RATIO, normalizeGenerationType } from "@/types/generator"
import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import {
  creditLedger,
  generationFeedbackCases,
  generationFeedbackEvents,
  generationRecords,
  users,
} from "@/src/server/db/schema"
import {
  serializeUserFeedbackCase,
  serializeUserGeneration,
} from "@/src/server/services/generation-response-serializers"
import { applyWalletRefundFromOriginalConsume } from "@/src/server/services/wallet-service"
import {
  createGenerationFeedbackCaseNo,
  createGenerationFeedbackEventNo,
  createGenerationNo,
} from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { compactBeijingDate, nowIso, startOfTodaySql } from "@/src/server/utils/time"
import type {
  GenerationFeedbackProblemType,
  StoredImageProvider,
} from "@/types/generator"

const MAX_AUTO_REGENERATIONS = 5
const CONTACT_NOTE_MAX_LENGTH = 1000
const PROBLEM_NOTE_MAX_LENGTH = 1000
const PROBLEM_TYPES = new Set<string>([
  "label_error",
  "spelling_error",
  "translation_error",
  "scene_mismatch",
  "layout_issue",
  "other",
])

type GenerationRow = typeof generationRecords.$inferSelect
type FeedbackCaseRow = typeof generationFeedbackCases.$inferSelect
type FeedbackEventRow = typeof generationFeedbackEvents.$inferSelect
type Executor = any

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function trimTo(value: string | null | undefined, maxLength: number) {
  const normalized = value?.trim() ?? ""
  return normalized ? Array.from(normalized).slice(0, maxLength).join("") : null
}

function normalizeProblemType(value: string) {
  return PROBLEM_TYPES.has(value) ? (value as GenerationFeedbackProblemType) : "other"
}

export function normalizeFeedbackTopic(topic: string) {
  return topic
    .replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "")
    .replace(/[，。！？；：、]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .slice(0, 255)
}

function sha256Hex(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex")
}

function createSceneKey(input: {
  normalizedTopic: string
  style: string
  aspectRatio: string
  provider: string
}) {
  return sha256Hex(
    [
      input.normalizedTopic,
      input.style,
      input.aspectRatio,
      input.provider,
    ].join("|"),
  )
}

function createPromptHash(prompt: string | null) {
  return prompt ? sha256Hex(prompt) : null
}

function removeBase64DataUrls(value: unknown): unknown {
  if (typeof value === "string" && /^data:[^;]+;base64,/i.test(value)) {
    return null
  }

  if (Array.isArray(value)) {
    return value.map((item) => removeBase64DataUrls(item))
  }

  if (!value || typeof value !== "object") {
    return value
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      removeBase64DataUrls(item),
    ]),
  )
}

function sanitizeJsonSnapshot(value: unknown) {
  return removeBase64DataUrls(value) as Record<string, unknown> | null
}

function getStoredAspectRatio(record: GenerationRow) {
  const payload = asRecord(record.inputPayload)
  return asString(payload?.aspectRatio) ?? DEFAULT_IMAGE_ASPECT_RATIO
}

function getPromptSnapshot(record: GenerationRow) {
  const generateResult = asRecord(record.generateResult)
  return asString(generateResult?.prompt)
}

function getGenerateResultSummary(record: GenerationRow) {
  const generateResult = asRecord(record.generateResult)
  if (!generateResult) return null

  const attempts = Array.isArray(generateResult.attempts)
    ? generateResult.attempts.map((attempt) => {
        const item = asRecord(attempt)
        return item
          ? {
              upstream: asString(item.upstream),
              attempt: asNumber(item.attempt),
              ok: item.ok === true,
              model: asString(item.model),
              status: asNumber(item.status),
              contentType: asString(item.contentType),
              error: asString(item.error)?.slice(0, 500) ?? null,
              durationMs: asNumber(item.durationMs),
              requestedCount: asNumber(item.requestedCount),
              returnedCount: asNumber(item.returnedCount),
            }
          : null
      })
    : undefined

  return {
    upstream: asString(generateResult.upstream),
    model: asString(generateResult.model),
    warning: asString(generateResult.warning),
    timings: sanitizeJsonSnapshot(generateResult.timings),
    attempts: attempts?.filter(Boolean),
  }
}

function getGenerateResultString(record: GenerationRow, key: string) {
  const generateResult = asRecord(record.generateResult)
  return asString(generateResult?.[key])
}

function sanitizeDownloadTopic(topic: string) {
  const cleaned = topic
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()

  return Array.from(cleaned || "vocab-card").slice(0, 40).join("")
}

function getDownloadProviderLabel(provider?: string | null) {
  if (provider === "openai" || provider === "gemini") return "Auto"
  if (provider === "jimeng") return "Jimeng"
  return "AI"
}

function buildFeedbackDownloadFileName(input: {
  topic: string
  provider?: string | null
  createdAt?: string | null
  regenerationIndex: number
}) {
  const prefix = `R${String(input.regenerationIndex).padStart(2, "0")}-`
  const topic = sanitizeDownloadTopic(input.topic)
  const provider = getDownloadProviderLabel(input.provider)
  const date = input.createdAt?.slice(0, 10).replace(/\D/g, "") || compactBeijingDate()

  return `${prefix}${topic}-${provider}-${date}.png`
}

function serializeFeedbackCase(row: FeedbackCaseRow) {
  return {
    id: String(row.id),
    caseNo: row.caseNo,
    userId: String(row.userId),
    rootGenerationId: String(row.rootGenerationId),
    latestGenerationId: row.latestGenerationId ? String(row.latestGenerationId) : null,
    topic: row.topic,
    normalizedTopic: row.normalizedTopic,
    sceneKey: row.sceneKey,
    promptHash: row.promptHash,
    style: row.style,
    provider: row.provider as StoredImageProvider | string,
    aspectRatio: row.aspectRatio,
    status: row.status,
    autoRegenerationAttemptCount: row.autoRegenerationAttemptCount,
    autoRegenerationSuccessCount: row.autoRegenerationSuccessCount,
    maxAutoRegenerations: row.maxAutoRegenerations,
    refundedCredits: row.refundedCredits,
    refundedAt: row.refundedAt,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    notifyChannel: row.notifyChannel,
    notifyStatus: row.notifyStatus,
    followupNote: row.followupNote,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastReportedAt: row.lastReportedAt,
    resolvedAt: row.resolvedAt,
    closedAt: row.closedAt,
  }
}

function serializeFeedbackEvent(row: FeedbackEventRow, caseNo?: string) {
  return {
    id: String(row.id),
    eventNo: row.eventNo,
    caseNo,
    caseId: String(row.caseId),
    reportedGenerationId: String(row.reportedGenerationId),
    createdGenerationId: row.createdGenerationId
      ? String(row.createdGenerationId)
      : null,
    eventType: row.eventType,
    feedbackRound: row.feedbackRound,
    problemType: row.problemType,
    problemNote: row.problemNote,
    imageUrlSnapshot: row.imageUrlSnapshot,
    topicSnapshot: row.topicSnapshot,
    promptSnapshot: row.promptSnapshot,
    generateResultSummary: row.generateResultSummary,
    provider: row.provider,
    model: row.model,
    upstream: row.upstream,
    createdAt: row.createdAt,
  }
}

function serializeGenerationSummary(row: GenerationRow | null) {
  if (!row) return null

  return {
    id: String(row.id),
    generationNo: row.generationNo,
    topic: row.topic,
    style: row.style,
    provider: row.provider,
    imageUrl: row.imageUrl,
    cost: row.costCredits,
    status: row.status,
    errorMessage: row.errorMessage,
    watermarkEnabled: Boolean(row.watermarkEnabled),
    sourceGenerationId: row.sourceGenerationId
      ? String(row.sourceGenerationId)
      : null,
    rootGenerationId: row.rootGenerationId ? String(row.rootGenerationId) : null,
    feedbackCaseId: row.feedbackCaseId ? String(row.feedbackCaseId) : null,
    regenerationIndex: row.regenerationIndex,
    billingMode: row.billingMode,
    qualityStatus: row.qualityStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function findRootGeneration(
  executor: Executor,
  reported: GenerationRow,
) {
  if (!reported.rootGenerationId) return reported

  const [root] = await executor
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.id, reported.rootGenerationId))
    .limit(1)
    .for("update")

  if (!root) {
    throw new Error("原始生成记录不存在")
  }

  return root as GenerationRow
}

async function getOrCreateFeedbackCase(input: {
  executor: Executor
  userId: number
  root: GenerationRow
  now: string
}) {
  const [existing] = await input.executor
    .select()
    .from(generationFeedbackCases)
    .where(eq(generationFeedbackCases.rootGenerationId, input.root.id))
    .limit(1)
    .for("update")

  if (existing) return existing as FeedbackCaseRow

  const prompt = getPromptSnapshot(input.root)
  const normalizedTopic = normalizeFeedbackTopic(input.root.topic)
  const aspectRatio = getStoredAspectRatio(input.root)
  const sceneKey = createSceneKey({
    normalizedTopic,
    style: input.root.style,
    aspectRatio,
    provider: input.root.provider,
  })

  const caseNo = createGenerationFeedbackCaseNo()
  await input.executor.insert(generationFeedbackCases).values({
    caseNo,
    userId: input.userId,
    rootGenerationId: input.root.id,
    latestGenerationId: input.root.id,
    topic: input.root.topic,
    normalizedTopic,
    sceneKey,
    promptHash: createPromptHash(prompt),
    style: input.root.style,
    provider: input.root.provider,
    aspectRatio,
    status: "auto_regenerating",
    autoRegenerationAttemptCount: 0,
    autoRegenerationSuccessCount: 0,
    maxAutoRegenerations: MAX_AUTO_REGENERATIONS,
    refundedCredits: 0,
    refundedAt: null,
    contactEmail: null,
    contactPhone: null,
    notifyChannel: null,
    notifyStatus: "not_required",
    followupNote: null,
    createdAt: input.now,
    updatedAt: input.now,
    lastReportedAt: null,
    resolvedAt: null,
    closedAt: null,
  })

  const [created] = await input.executor
    .select()
    .from(generationFeedbackCases)
    .where(eq(generationFeedbackCases.caseNo, caseNo))
    .limit(1)
    .for("update")

  if (!created) {
    throw new Error("反馈记录创建失败")
  }

  return created as FeedbackCaseRow
}

async function getActiveCompensationGeneration(
  executor: Executor,
  caseId: number,
) {
  const [active] = await executor
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.feedbackCaseId, caseId),
        eq(generationRecords.billingMode, "quality_compensation"),
        inArray(generationRecords.status, ["queued", "processing"]),
      ),
    )
    .orderBy(desc(generationRecords.createdAt))
    .limit(1)

  return (active as GenerationRow | undefined) ?? null
}

async function createFeedbackEvent(input: {
  executor: Executor
  feedbackCase: FeedbackCaseRow
  reported: GenerationRow
  problemType: string
  problemNote: string | null
  requestId: string
  feedbackRound: number
  now: string
}) {
  const eventNo = createGenerationFeedbackEventNo()
  await input.executor.insert(generationFeedbackEvents).values({
    eventNo,
    caseId: input.feedbackCase.id,
    userId: input.feedbackCase.userId,
    reportedGenerationId: input.reported.id,
    createdGenerationId: null,
    requestId: input.requestId,
    eventType: "user_report",
    feedbackRound: input.feedbackRound,
    problemType: input.problemType,
    problemNote: input.problemNote,
    imageUrlSnapshot: input.reported.imageUrl,
    topicSnapshot: input.reported.topic,
    inputPayloadSnapshot: sanitizeJsonSnapshot(input.reported.inputPayload),
    expandResultSnapshot: sanitizeJsonSnapshot(input.reported.expandResult),
    promptSnapshot: getPromptSnapshot(input.reported),
    generateResultSummary: getGenerateResultSummary(input.reported),
    provider: input.reported.provider,
    model: getGenerateResultString(input.reported, "model"),
    upstream: getGenerateResultString(input.reported, "upstream"),
    createdAt: input.now,
  })

  const [event] = await input.executor
    .select()
    .from(generationFeedbackEvents)
    .where(eq(generationFeedbackEvents.eventNo, eventNo))
    .limit(1)

  if (!event) {
    throw new Error("反馈事件创建失败")
  }

  return event as FeedbackEventRow
}

async function createCompensationGeneration(input: {
  executor: Executor
  feedbackCase: FeedbackCaseRow
  event: FeedbackEventRow
  reported: GenerationRow
  root: GenerationRow
  nextIndex: number
  now: string
}) {
  const generationNo = createGenerationNo()
  const aspectRatio = getStoredAspectRatio(input.reported)

  await input.executor.insert(generationRecords).values({
    generationNo,
    requestId: `FB-${generationNo}`,
    userId: input.root.userId,
    batchId: null,
    batchIndex: null,
    sourceGenerationId: input.reported.id,
    rootGenerationId: input.root.id,
    feedbackCaseId: input.feedbackCase.id,
    regenerationIndex: input.nextIndex,
    billingMode: "quality_compensation",
    qualityStatus: "normal",
    generationType: normalizeGenerationType(input.reported.generationType),
    topic: input.reported.topic,
    style: input.reported.style,
    provider: input.reported.provider,
    costCredits: 0,
    status: "processing",
    imageUrl: null,
    watermarkEnabled: input.reported.watermarkEnabled,
    watermarkedImageUrl: null,
    watermarkRenderVersion: null,
    watermarkRenderedAt: null,
    inputPayload: {
      ...(asRecord(input.reported.inputPayload) ?? {}),
      generationType: normalizeGenerationType(input.reported.generationType),
      topic: input.reported.topic,
      style: input.reported.style,
      provider: input.reported.provider,
      aspectRatio,
      billingMode: "quality_compensation",
      feedbackCaseNo: input.feedbackCase.caseNo,
      sourceGenerationNo: input.reported.generationNo,
      rootGenerationNo: input.root.generationNo,
      sourceBatchId: input.reported.batchId,
      sourceBatchIndex: input.reported.batchIndex,
      batchNo: null,
      batchIndex: null,
      variantGroupNo: null,
      variantIndex: 1,
      variantCount: 1,
      variantTotalCostCredits: 0,
      regenerationIndex: input.nextIndex,
    },
    expandResult: null,
    generateResult: null,
    errorMessage: null,
    downloadFileName: buildFeedbackDownloadFileName({
      topic: input.reported.topic,
      provider: input.reported.provider,
      createdAt: input.now,
      regenerationIndex: input.nextIndex,
    }),
    queuedAt: null,
    startedAt: null,
    completedAt: null,
    createdAt: input.now,
    updatedAt: input.now,
  })

  const [created] = await input.executor
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.generationNo, generationNo))
    .limit(1)

  if (!created) {
    throw new Error("补生成任务创建失败")
  }

  await input.executor
    .update(generationFeedbackEvents)
    .set({
      createdGenerationId: created.id,
    })
    .where(eq(generationFeedbackEvents.id, input.event.id))

  await input.executor
    .update(generationFeedbackCases)
    .set({
      latestGenerationId: created.id,
      autoRegenerationAttemptCount:
        input.feedbackCase.autoRegenerationAttemptCount + 1,
      status: "waiting_generation",
      updatedAt: input.now,
      lastReportedAt: input.now,
    })
    .where(eq(generationFeedbackCases.id, input.feedbackCase.id))

  await input.executor
    .update(generationRecords)
    .set({
      qualityStatus: "reported",
      updatedAt: input.now,
    })
    .where(eq(generationRecords.id, input.reported.id))

  return created as GenerationRow
}

async function refreshCaseById(executor: Executor, caseId: number) {
  const [row] = await executor
    .select()
    .from(generationFeedbackCases)
    .where(eq(generationFeedbackCases.id, caseId))
    .limit(1)

  if (!row) throw new Error("反馈记录不存在")
  return row as FeedbackCaseRow
}

async function refreshEventById(executor: Executor, eventId: number) {
  const [row] = await executor
    .select()
    .from(generationFeedbackEvents)
    .where(eq(generationFeedbackEvents.id, eventId))
    .limit(1)

  if (!row) throw new Error("反馈事件不存在")
  return row as FeedbackEventRow
}

export async function submitGenerationQualityFeedback(input: {
  userId: number
  generationNo: string
  problemType: string
  problemNote?: string | null
  requestId: string
}) {
  await ensureDatabaseSchema()

  const problemType = normalizeProblemType(input.problemType)
  const problemNote = trimTo(input.problemNote, PROBLEM_NOTE_MAX_LENGTH)
  const requestId = input.requestId.trim().slice(0, 128)
  if (requestId.length < 6) {
    throw new Error("请求参数不合法")
  }

  const result = await db.transaction(async (tx) => {
    const [reported] = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.generationNo, input.generationNo))
      .limit(1)
      .for("update")

    if (!reported) {
      throw new Error("生成记录不存在")
    }
    if (reported.userId !== input.userId) {
      throw new Error("生成记录不存在")
    }
    if (reported.status !== "success") {
      throw new Error("只有已完成图片可以反馈有误")
    }

    const root = await findRootGeneration(tx, reported as GenerationRow)
    const now = nowIso()
    const feedbackCase = await getOrCreateFeedbackCase({
      executor: tx,
      userId: input.userId,
      root,
      now,
    })

    if (feedbackCase.status === "closed") {
      throw new Error("该反馈已关闭")
    }

    const activeGeneration = await getActiveCompensationGeneration(
      tx,
      feedbackCase.id,
    )
    if (activeGeneration) {
      return {
        feedbackCase,
        event: null,
        generation: activeGeneration,
        nextAction: "already_processing",
        didRefund: false,
      } as const
    }

    const [duplicateEvent] = await tx
      .select()
      .from(generationFeedbackEvents)
      .where(
        and(
          eq(generationFeedbackEvents.reportedGenerationId, reported.id),
          eq(generationFeedbackEvents.eventType, "user_report"),
        ),
      )
      .orderBy(desc(generationFeedbackEvents.createdAt), desc(generationFeedbackEvents.id))
      .limit(1)

    if (duplicateEvent) {
      const duplicateGeneration = duplicateEvent.createdGenerationId
        ? (
            await tx
              .select()
              .from(generationRecords)
              .where(eq(generationRecords.id, duplicateEvent.createdGenerationId))
              .limit(1)
          )[0] ?? null
        : null

      if (duplicateGeneration?.status !== "failed") {
        return {
          feedbackCase,
          event: duplicateEvent as FeedbackEventRow,
          generation: duplicateGeneration as GenerationRow | null,
          nextAction: duplicateEvent.createdGenerationId
            ? "regenerating"
            : "contact_required",
          didRefund: false,
        } as const
      }
    }

    let didRefund = false
    let nextCase = feedbackCase
    if (feedbackCase.refundedCredits <= 0 && root.costCredits > 0) {
      await applyWalletRefundFromOriginalConsume(tx, {
        userId: input.userId,
        changeType: "generation_quality_refund",
        credits: root.costCredits,
        relatedGenerationId: root.id,
        remark: `图片质量反馈退回：${root.topic}`,
      })

      await tx
        .update(generationFeedbackCases)
        .set({
          refundedCredits: root.costCredits,
          refundedAt: now,
          updatedAt: now,
        })
        .where(eq(generationFeedbackCases.id, feedbackCase.id))
      nextCase = await refreshCaseById(tx, feedbackCase.id)
      didRefund = true
    }

    const feedbackRound =
      nextCase.autoRegenerationSuccessCount + 1 > MAX_AUTO_REGENERATIONS
        ? MAX_AUTO_REGENERATIONS + 1
        : nextCase.autoRegenerationSuccessCount + 1
    const event = await createFeedbackEvent({
      executor: tx,
      feedbackCase: nextCase,
      reported: reported as GenerationRow,
      problemType,
      problemNote,
      requestId,
      feedbackRound,
      now,
    })

    if (nextCase.autoRegenerationSuccessCount >= nextCase.maxAutoRegenerations) {
      await tx
        .update(generationFeedbackCases)
        .set({
          status: "needs_followup",
          notifyStatus:
            nextCase.notifyStatus === "pending" ? "pending" : "not_required",
          updatedAt: now,
          lastReportedAt: now,
        })
        .where(eq(generationFeedbackCases.id, nextCase.id))

      await tx
        .update(generationRecords)
        .set({
          qualityStatus: "followup_pending",
          updatedAt: now,
        })
        .where(eq(generationRecords.id, reported.id))

      return {
        feedbackCase: await refreshCaseById(tx, nextCase.id),
        event,
        generation: null,
        nextAction: "contact_required",
        didRefund,
      } as const
    }

    const generation = await createCompensationGeneration({
      executor: tx,
      feedbackCase: nextCase,
      event,
      reported: reported as GenerationRow,
      root,
      nextIndex: nextCase.autoRegenerationSuccessCount + 1,
      now,
    })

    return {
      feedbackCase: await refreshCaseById(tx, nextCase.id),
      event: await refreshEventById(tx, event.id),
      generation,
      nextAction: "regenerating",
      didRefund,
    } as const
  })

  const shouldProcessGeneration =
    result.nextAction === "regenerating" &&
    result.generation &&
    (result.generation.status === "queued" ||
      result.generation.status === "processing")
  const backgroundGenerationId =
    shouldProcessGeneration && result.generation ? result.generation.id : null

  return {
    publicResult: {
      case: serializeUserFeedbackCase(result.feedbackCase),
      nextAction: result.nextAction,
      generation: result.generation
        ? serializeUserGeneration(result.generation)
        : null,
      didRefund: result.didRefund,
    },
    backgroundGenerationId,
  }
}

export async function submitGenerationFeedbackContact(input: {
  userId: number
  caseNo: string
  email?: string | null
  phone?: string | null
  notifyChannel: string
  note?: string | null
}) {
  await ensureDatabaseSchema()

  const email = trimTo(input.email, 191)
  const phone = trimTo(input.phone, 20)
  const note = trimTo(input.note, CONTACT_NOTE_MAX_LENGTH)
  const notifyChannel =
    input.notifyChannel === "sms" ||
    input.notifyChannel === "email" ||
    input.notifyChannel === "both"
      ? input.notifyChannel
      : null

  if (!email && !phone) {
    throw new Error("请至少留下手机号或邮箱")
  }
  if (!notifyChannel) {
    throw new Error("请选择通知方式")
  }

  const feedbackCase = await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(generationFeedbackCases)
      .where(eq(generationFeedbackCases.caseNo, input.caseNo))
      .limit(1)
      .for("update")

    if (!row || row.userId !== input.userId) {
      throw new Error("反馈记录不存在")
    }

    const now = nowIso()
    await tx
      .update(generationFeedbackCases)
      .set({
        contactEmail: email,
        contactPhone: phone,
        notifyChannel,
        notifyStatus: "pending",
        followupNote: note,
        status: row.status === "closed" ? row.status : "needs_followup",
        updatedAt: now,
      })
      .where(eq(generationFeedbackCases.id, row.id))

    await tx.insert(generationFeedbackEvents).values({
      eventNo: createGenerationFeedbackEventNo(),
      caseId: row.id,
      userId: row.userId,
      reportedGenerationId: row.latestGenerationId ?? row.rootGenerationId,
      createdGenerationId: null,
      requestId: null,
      eventType: "contact_submitted",
      feedbackRound: row.autoRegenerationSuccessCount,
      problemType: null,
      problemNote: note,
      imageUrlSnapshot: null,
      topicSnapshot: row.topic,
      inputPayloadSnapshot: null,
      expandResultSnapshot: null,
      promptSnapshot: null,
      generateResultSummary: {
        contactEmail: email,
        contactPhone: phone,
        notifyChannel,
      },
      provider: row.provider,
      model: null,
      upstream: null,
      createdAt: now,
    })

    return refreshCaseById(tx, row.id)
  })

  return {
    case: serializeUserFeedbackCase(feedbackCase),
  }
}

export async function syncFeedbackCaseAfterGenerationProcessed(generationId: number) {
  await ensureDatabaseSchema()

  const [record] = await db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.id, generationId))
    .limit(1)

  if (
    !record ||
    record.billingMode !== "quality_compensation" ||
    !record.feedbackCaseId
  ) {
    return null
  }

  const [stats] = await db
    .select({
      successCount: sql<number>`coalesce(sum(case when ${generationRecords.status} = 'success' then 1 else 0 end), 0)`,
      activeCount: sql<number>`coalesce(sum(case when ${generationRecords.status} in ('queued', 'processing') then 1 else 0 end), 0)`,
      latestSuccessId: sql<number | null>`max(case when ${generationRecords.status} = 'success' then ${generationRecords.id} else null end)`,
      latestAttemptId: sql<number | null>`max(${generationRecords.id})`,
    })
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.feedbackCaseId, record.feedbackCaseId),
        eq(generationRecords.billingMode, "quality_compensation"),
      ),
    )

  const [feedbackCase] = await db
    .select()
    .from(generationFeedbackCases)
    .where(eq(generationFeedbackCases.id, record.feedbackCaseId))
    .limit(1)

  if (!feedbackCase) return null

  const now = nowIso()
  const activeCount = Number(stats?.activeCount ?? 0)
  const successCount = Number(stats?.successCount ?? 0)
  const terminalStatus = new Set(["needs_followup", "resolved", "closed"])
  const nextStatus =
    activeCount > 0
      ? "waiting_generation"
      : terminalStatus.has(feedbackCase.status)
        ? feedbackCase.status
        : "auto_regenerating"

  await db
    .update(generationFeedbackCases)
    .set({
      autoRegenerationSuccessCount: successCount,
      latestGenerationId:
        stats?.latestAttemptId ??
        stats?.latestSuccessId ??
        feedbackCase.latestGenerationId,
      status: nextStatus,
      updatedAt: now,
    })
    .where(eq(generationFeedbackCases.id, feedbackCase.id))

  if (
    record.status === "failed" &&
    record.sourceGenerationId &&
    !terminalStatus.has(feedbackCase.status)
  ) {
    await db
      .update(generationRecords)
      .set({
        qualityStatus: "normal",
        updatedAt: now,
      })
      .where(eq(generationRecords.id, record.sourceGenerationId))
  }

  return refreshCaseById(db, feedbackCase.id)
}

function getCaseListConditions(filters?: {
  status?: string
  email?: string
  phone?: string
  problemType?: string
  provider?: string
  sceneKey?: string
  reachedLimit?: boolean
}) {
  const conditions: SQL[] = []

  if (filters?.status?.trim()) {
    conditions.push(eq(generationFeedbackCases.status, filters.status.trim()))
  }
  if (filters?.provider?.trim()) {
    conditions.push(eq(generationFeedbackCases.provider, filters.provider.trim()))
  }
  if (filters?.sceneKey?.trim()) {
    conditions.push(eq(generationFeedbackCases.sceneKey, filters.sceneKey.trim()))
  }
  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.phone?.trim()) {
    conditions.push(like(users.phone, `%${filters.phone.trim()}%`))
  }
  if (filters?.problemType?.trim()) {
    conditions.push(
      sql`(
        select ${generationFeedbackEvents.problemType}
        from ${generationFeedbackEvents}
        where ${generationFeedbackEvents.caseId} = ${generationFeedbackCases.id}
          and ${generationFeedbackEvents.eventType} = 'user_report'
        order by ${generationFeedbackEvents.createdAt} desc, ${generationFeedbackEvents.id} desc
        limit 1
      ) = ${filters.problemType.trim()}`,
    )
  }
  if (filters?.reachedLimit) {
    conditions.push(
      sql`${generationFeedbackCases.autoRegenerationSuccessCount} >= ${generationFeedbackCases.maxAutoRegenerations}`,
    )
  }

  return conditions
}

export async function listSuperadminGenerationFeedbackCases(input?: {
  status?: string
  email?: string
  phone?: string
  problemType?: string
  provider?: string
  sceneKey?: string
  reachedLimit?: boolean
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()

  const { page, pageSize, offset } = normalizePagination({
    page: input?.page,
    pageSize: input?.pageSize,
  })
  const conditions = getCaseListConditions(input)
  const where = conditions.length ? and(...conditions) : undefined

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        feedbackCase: generationFeedbackCases,
        email: users.email,
        phone: users.phone,
        latestStatus: generationRecords.status,
        latestImageUrl: generationRecords.imageUrl,
      })
      .from(generationFeedbackCases)
      .innerJoin(users, eq(users.id, generationFeedbackCases.userId))
      .leftJoin(
        generationRecords,
        eq(generationRecords.id, generationFeedbackCases.latestGenerationId),
      )
      .where(where)
      .orderBy(
        desc(generationFeedbackCases.lastReportedAt),
        desc(generationFeedbackCases.id),
      )
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(generationFeedbackCases)
      .innerJoin(users, eq(users.id, generationFeedbackCases.userId))
      .leftJoin(
        generationRecords,
        eq(generationRecords.id, generationFeedbackCases.latestGenerationId),
      )
      .where(where),
  ])

  const caseIds = rows.map((row) => row.feedbackCase.id)
  const latestEvents = caseIds.length
    ? await db
        .select({
          caseId: generationFeedbackEvents.caseId,
          problemType: generationFeedbackEvents.problemType,
          problemNote: generationFeedbackEvents.problemNote,
          createdAt: generationFeedbackEvents.createdAt,
        })
        .from(generationFeedbackEvents)
        .where(
          and(
            inArray(generationFeedbackEvents.caseId, caseIds),
            eq(generationFeedbackEvents.eventType, "user_report"),
          ),
        )
        .orderBy(desc(generationFeedbackEvents.createdAt), desc(generationFeedbackEvents.id))
    : []
  const latestEventByCaseId = new Map<number, (typeof latestEvents)[number]>()
  for (const event of latestEvents) {
    if (!latestEventByCaseId.has(event.caseId)) {
      latestEventByCaseId.set(event.caseId, event)
    }
  }

  const items = rows.map((row) => ({
      ...serializeFeedbackCase(row.feedbackCase),
      user: {
        id: String(row.feedbackCase.userId),
        email: row.email,
        phone: row.phone,
      },
      latestGeneration: {
        id: row.feedbackCase.latestGenerationId
          ? String(row.feedbackCase.latestGenerationId)
          : null,
        status: row.latestStatus,
        imageUrl: row.latestImageUrl,
      },
      latestEvent: latestEventByCaseId.get(row.feedbackCase.id) ?? null,
    }))

  return {
    items,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function getSuperadminGenerationFeedbackCaseDetail(caseNo: string) {
  await ensureDatabaseSchema()

  const [row] = await db
    .select({
      feedbackCase: generationFeedbackCases,
      email: users.email,
      phone: users.phone,
      name: users.name,
      userNo: users.userNo,
    })
    .from(generationFeedbackCases)
    .innerJoin(users, eq(users.id, generationFeedbackCases.userId))
    .where(eq(generationFeedbackCases.caseNo, caseNo))
    .limit(1)

  if (!row) return null

  const [events, generations, ledgerRows] = await Promise.all([
    db
      .select()
      .from(generationFeedbackEvents)
      .where(eq(generationFeedbackEvents.caseId, row.feedbackCase.id))
      .orderBy(asc(generationFeedbackEvents.createdAt)),
    db
      .select()
      .from(generationRecords)
      .where(
        sql`${generationRecords.id} = ${row.feedbackCase.rootGenerationId} or ${generationRecords.feedbackCaseId} = ${row.feedbackCase.id}`,
      )
      .orderBy(asc(generationRecords.createdAt)),
    db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.relatedGenerationId, row.feedbackCase.rootGenerationId))
      .orderBy(desc(creditLedger.createdAt)),
  ])

  return {
    case: serializeFeedbackCase(row.feedbackCase),
    user: {
      id: String(row.feedbackCase.userId),
      userNo: row.userNo,
      email: row.email,
      phone: row.phone,
      name: row.name,
    },
    events: events.map((event) =>
      serializeFeedbackEvent(event, row.feedbackCase.caseNo),
    ),
    generations: generations.map(serializeGenerationSummary),
    ledger: ledgerRows.map((item) => ({
      id: String(item.id),
      ledgerNo: item.ledgerNo,
      changeType: item.changeType,
      direction: item.direction,
      credits: item.credits,
      balanceBefore: item.balanceBefore,
      balanceAfter: item.balanceAfter,
      remark: item.remark,
      createdAt: item.createdAt,
    })),
  }
}

export async function getSuperadminGenerationFeedbackStats() {
  await ensureDatabaseSchema()

  const today = startOfTodaySql()
  const [
    [summary],
    [todayReportSummary],
    userRows,
    sceneRows,
    promptRows,
    limitRows,
  ] = await Promise.all([
    db
      .select({
        totalCases: count(),
        needsFollowup: sql<number>`coalesce(sum(case when ${generationFeedbackCases.status} = 'needs_followup' then 1 else 0 end), 0)`,
        refundedCredits: sql<number>`coalesce(sum(${generationFeedbackCases.refundedCredits}), 0)`,
      })
      .from(generationFeedbackCases),
    db
      .select({
        todayReports: count(),
      })
      .from(generationFeedbackEvents)
      .where(
        and(
          eq(generationFeedbackEvents.eventType, "user_report"),
          sql`${generationFeedbackEvents.createdAt} >= ${today}`,
        ),
      ),
    db
      .select({
        userId: generationFeedbackCases.userId,
        email: users.email,
        phone: users.phone,
        caseCount: sql<number>`count(distinct ${generationFeedbackCases.id})`,
        eventCount: sql<number>`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`,
        sceneCount: sql<number>`count(distinct ${generationFeedbackCases.sceneKey})`,
        needsFollowupCount: sql<number>`count(distinct case when ${generationFeedbackCases.status} = 'needs_followup' then ${generationFeedbackCases.id} else null end)`,
      })
      .from(generationFeedbackCases)
      .innerJoin(users, eq(users.id, generationFeedbackCases.userId))
      .leftJoin(
        generationFeedbackEvents,
        eq(generationFeedbackEvents.caseId, generationFeedbackCases.id),
      )
      .groupBy(generationFeedbackCases.userId, users.email, users.phone)
      .orderBy(desc(sql`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`))
      .limit(10),
    db
      .select({
        normalizedTopic: generationFeedbackCases.normalizedTopic,
        sceneKey: generationFeedbackCases.sceneKey,
        caseCount: sql<number>`count(distinct ${generationFeedbackCases.id})`,
        eventCount: sql<number>`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`,
        userCount: sql<number>`count(distinct ${generationFeedbackCases.userId})`,
        needsFollowupCount: sql<number>`count(distinct case when ${generationFeedbackCases.status} = 'needs_followup' then ${generationFeedbackCases.id} else null end)`,
      })
      .from(generationFeedbackCases)
      .leftJoin(
        generationFeedbackEvents,
        eq(generationFeedbackEvents.caseId, generationFeedbackCases.id),
      )
      .groupBy(generationFeedbackCases.normalizedTopic, generationFeedbackCases.sceneKey)
      .orderBy(desc(sql`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`))
      .limit(10),
    db
      .select({
        promptHash: generationFeedbackCases.promptHash,
        topic: sql<string>`min(${generationFeedbackCases.topic})`,
        provider: sql<string>`min(${generationFeedbackCases.provider})`,
        caseCount: sql<number>`count(distinct ${generationFeedbackCases.id})`,
        eventCount: sql<number>`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`,
        needsFollowupCount: sql<number>`count(distinct case when ${generationFeedbackCases.status} = 'needs_followup' then ${generationFeedbackCases.id} else null end)`,
      })
      .from(generationFeedbackCases)
      .leftJoin(
        generationFeedbackEvents,
        eq(generationFeedbackEvents.caseId, generationFeedbackCases.id),
      )
      .where(sql`${generationFeedbackCases.promptHash} is not null`)
      .groupBy(generationFeedbackCases.promptHash)
      .orderBy(desc(sql`count(distinct case when ${generationFeedbackEvents.eventType} = 'user_report' then ${generationFeedbackEvents.id} else null end)`))
      .limit(10),
    db
      .select({
        feedbackCase: generationFeedbackCases,
        email: users.email,
        phone: users.phone,
      })
      .from(generationFeedbackCases)
      .innerJoin(users, eq(users.id, generationFeedbackCases.userId))
      .where(eq(generationFeedbackCases.status, "needs_followup"))
      .orderBy(desc(generationFeedbackCases.updatedAt))
      .limit(10),
  ])

  return {
    summary: {
      totalCases: Number(summary?.totalCases ?? 0),
      needsFollowup: Number(summary?.needsFollowup ?? 0),
      refundedCredits: Number(summary?.refundedCredits ?? 0),
      todayReports: Number(todayReportSummary?.todayReports ?? 0),
    },
    topUsers: userRows.map((row) => ({
      userId: String(row.userId),
      email: row.email,
      phone: row.phone,
      caseCount: Number(row.caseCount ?? 0),
      eventCount: Number(row.eventCount ?? 0),
      sceneCount: Number(row.sceneCount ?? 0),
      needsFollowupCount: Number(row.needsFollowupCount ?? 0),
    })),
    topScenes: sceneRows.map((row) => ({
      normalizedTopic: row.normalizedTopic,
      sceneKey: row.sceneKey,
      caseCount: Number(row.caseCount ?? 0),
      eventCount: Number(row.eventCount ?? 0),
      userCount: Number(row.userCount ?? 0),
      needsFollowupCount: Number(row.needsFollowupCount ?? 0),
    })),
    topPrompts: promptRows.map((row) => ({
      promptHash: row.promptHash,
      topic: row.topic,
      provider: row.provider,
      caseCount: Number(row.caseCount ?? 0),
      eventCount: Number(row.eventCount ?? 0),
      needsFollowupCount: Number(row.needsFollowupCount ?? 0),
    })),
    reachedLimitCases: limitRows.map((row) => ({
      ...serializeFeedbackCase(row.feedbackCase),
      user: {
        id: String(row.feedbackCase.userId),
        email: row.email,
        phone: row.phone,
      },
    })),
  }
}

export async function updateSuperadminGenerationFeedbackCase(input: {
  caseNo: string
  action: "resolved" | "closed" | "note"
  note?: string | null
}) {
  await ensureDatabaseSchema()

  const feedbackCase = await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(generationFeedbackCases)
      .where(eq(generationFeedbackCases.caseNo, input.caseNo))
      .limit(1)
      .for("update")

    if (!row) {
      throw new Error("反馈记录不存在")
    }

    const now = nowIso()
    const note = trimTo(input.note, CONTACT_NOTE_MAX_LENGTH)
    const nextStatus =
      input.action === "resolved"
        ? "resolved"
        : input.action === "closed"
          ? "closed"
          : row.status

    await tx
      .update(generationFeedbackCases)
      .set({
        status: nextStatus,
        followupNote: note ?? row.followupNote,
        resolvedAt: input.action === "resolved" ? now : row.resolvedAt,
        closedAt: input.action === "closed" ? now : row.closedAt,
        updatedAt: now,
      })
      .where(eq(generationFeedbackCases.id, row.id))

    await tx.insert(generationFeedbackEvents).values({
      eventNo: createGenerationFeedbackEventNo(),
      caseId: row.id,
      userId: row.userId,
      reportedGenerationId: row.latestGenerationId ?? row.rootGenerationId,
      createdGenerationId: null,
      requestId: null,
      eventType:
        input.action === "resolved"
          ? "resolved"
          : input.action === "closed"
            ? "closed"
            : "admin_note",
      feedbackRound: row.autoRegenerationSuccessCount,
      problemType: null,
      problemNote: note,
      imageUrlSnapshot: null,
      topicSnapshot: row.topic,
      inputPayloadSnapshot: null,
      expandResultSnapshot: null,
      promptSnapshot: null,
      generateResultSummary: null,
      provider: row.provider,
      model: null,
      upstream: null,
      createdAt: now,
    })

    return refreshCaseById(tx, row.id)
  })

  return {
    case: serializeFeedbackCase(feedbackCase),
  }
}
