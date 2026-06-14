import "server-only"

import {
  normalizeGenerationType,
  type GenerationFeedbackCaseStatus,
  type GenerationInteractiveMapPayload,
  type GenerationQualityStatus,
  type GenerationStatus,
  type StoredImageProvider,
  type UserGenerationFeedbackCasePayload,
  type UserGenerationPayload,
} from "@/types/generator"
import { generationFeedbackCases, generationRecords } from "@/src/server/db/schema"
import { sanitizePublicGenerationErrorMessage } from "@/src/server/integrations/ai/image-error-format"

type GenerationRow = typeof generationRecords.$inferSelect
type FeedbackCaseRow = typeof generationFeedbackCases.$inferSelect
type GenerationPublicRow = Pick<
  GenerationRow,
  | "generationNo"
  | "batchIndex"
  | "variantGroupNo"
  | "variantIndex"
  | "variantCount"
  | "variantTotalCostCredits"
  | "regenerationIndex"
  | "qualityStatus"
  | "generationType"
  | "topic"
  | "style"
  | "provider"
  | "imageUrl"
  | "costCredits"
  | "status"
  | "watermarkEnabled"
  | "interactiveMap"
  | "errorMessage"
  | "downloadFileName"
  | "createdAt"
  | "updatedAt"
>

type GenerationOverride = {
  batchIndex?: number | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  variantTotalCostCredits?: number | null
}

export function serializeUserGeneration(
  record: GenerationPublicRow,
  override: GenerationOverride = {},
): UserGenerationPayload {
  return {
    generationNo: record.generationNo,
    title: record.topic,
    generationType: normalizeGenerationType(record.generationType),
    topic: record.topic,
    style: record.style,
    provider: record.provider as StoredImageProvider | string | null,
    imageUrl: record.imageUrl,
    cost: record.costCredits,
    status: record.status as GenerationStatus | string,
    errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
    variantGroupNo: override.variantGroupNo ?? record.variantGroupNo,
    variantIndex: override.variantIndex ?? record.variantIndex,
    variantCount: override.variantCount ?? record.variantCount,
    variantTotalCostCredits:
      override.variantTotalCostCredits ?? record.variantTotalCostCredits,
    batchIndex: override.batchIndex ?? record.batchIndex,
    qualityStatus: record.qualityStatus as GenerationQualityStatus | string,
    regenerationIndex: record.regenerationIndex,
    watermarkEnabled: Boolean(record.watermarkEnabled),
    interactiveMap: record.interactiveMap as GenerationInteractiveMapPayload | null,
    downloadFileName: record.downloadFileName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

export function serializeUserGenerationDetail(record: GenerationPublicRow) {
  const generation = serializeUserGeneration(record)

  return {
    generationNo: generation.generationNo,
    title: generation.title,
    generationType: generation.generationType,
    topic: generation.topic,
    style: generation.style,
    provider: generation.provider,
    imageUrl: generation.imageUrl,
    cost: generation.cost,
    status: generation.status,
    errorMessage: generation.errorMessage,
    variantGroupNo: generation.variantGroupNo,
    variantIndex: generation.variantIndex,
    variantCount: generation.variantCount,
    regenerationIndex: generation.regenerationIndex,
    watermarkEnabled: generation.watermarkEnabled,
    interactiveMap: generation.interactiveMap,
    downloadFileName: generation.downloadFileName,
  }
}

export function serializeUserFeedbackCase(
  row: FeedbackCaseRow,
): UserGenerationFeedbackCasePayload {
  return {
    caseNo: row.caseNo,
    topic: row.topic,
    style: row.style,
    provider: row.provider as StoredImageProvider | string,
    aspectRatio: row.aspectRatio,
    status: row.status as GenerationFeedbackCaseStatus | string,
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
