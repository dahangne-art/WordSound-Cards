export type CardStyle = "scene" | "cross-section" | "cartoon"

export const GENERATION_TYPE_VALUES = ["image", "vocab_card"] as const
export const IMAGE_PROVIDER_VALUES = ["gemini", "openai"] as const
export const IMAGE_ASPECT_RATIO_VALUES = [
  "16:9",
  "4:3",
  "3:2",
  "1:1",
  "2:3",
  "3:4",
  "9:16",
  "auto",
] as const

export type GenerationType = (typeof GENERATION_TYPE_VALUES)[number]
export type ImageProvider = (typeof IMAGE_PROVIDER_VALUES)[number]
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIO_VALUES)[number]
export type StoredImageProvider = ImageProvider | "jimeng"
export type ImageGenerationUpstream =
  | "local_openai"
  | "pytn_primary"
  | "pytn_fallback"
  | "flxapi"
  | "openai_1024"
  | "ithnik_openai_legacy"
  | "ithnik_gemini"
  | "ithnik_openai"
  | "ithnik_nanobanana_legacy"
  | "ithnik_nanobanana"
  | "justicewonderful"
export type GenerationStatus = "queued" | "processing" | "success" | "failed"
export type GenerationVariantGroupStatus =
  | "queued"
  | "processing"
  | "partial_success"
  | "success"
  | "failed"
export type GenerationBillingMode = "normal" | "quality_compensation"
export type GenerationQualityStatus =
  | "normal"
  | "reported"
  | "replaced"
  | "followup_pending"
export type GenerationFeedbackCaseStatus =
  | "auto_regenerating"
  | "waiting_generation"
  | "needs_followup"
  | "resolved"
  | "closed"
export type GenerationFeedbackProblemType =
  | "label_error"
  | "spelling_error"
  | "translation_error"
  | "scene_mismatch"
  | "layout_issue"
  | "other"
export type GenerationBatchStatus =
  | "queued"
  | "processing"
  | "partial_success"
  | "success"
  | "failed"
  | "cancelled"
export type GenerationBatchExportStatus =
  | "processing"
  | "success"
  | "failed"
  | "expired"
export type GenerationBatchExportMode = "selected" | "all_success"
export type GenerationBatchRetryMode =
  | "retry_failed_variants"
  | "retry_unavailable_topics"
  | "failed_variants"
  | "unavailable_topics"

export function normalizeGenerationType(value: unknown): GenerationType {
  return value === "image" || value === "vocab_card" ? value : "vocab_card"
}

export function isGeneralImageGeneration(value: unknown) {
  return normalizeGenerationType(value) === "image"
}

export function isVocabCardGeneration(value: unknown) {
  return normalizeGenerationType(value) === "vocab_card"
}

export function isImageProvider(value: unknown): value is ImageProvider {
  return value === "gemini" || value === "openai"
}

export const DEFAULT_IMAGE_ASPECT_RATIO: ImageAspectRatio = "auto"

export function isImageAspectRatio(value: unknown): value is ImageAspectRatio {
  return IMAGE_ASPECT_RATIO_VALUES.some((item) => item === value)
}

export interface WordItem {
  en: string
  ipa: string
  zh: string
}

export type NormalizedBox = {
  x: number
  y: number
  w: number
  h: number
}

export type PixelBox = NormalizedBox

export type InteractiveWordStatus = 1 | 2 | 3

export interface GenerationInteractiveWordPayload {
  expectedEn: string
  ocrText: string
  status: 1 | 2
  correctedEn: string
  ipa: string
  zh: string
  box: NormalizedBox
  hotspotBox: NormalizedBox
  rawBox: PixelBox
  ocrIds: string[]
  confidence: number
  audioUrl: string
  reason?: string
}

export interface GenerationInteractiveExtraWordPayload {
  status: 3
  ocrText: string
  box: NormalizedBox
  hotspotBox: NormalizedBox
  rawBox: PixelBox
  ocrIds: string[]
  confidence: number
  reason?: string
}

export interface GenerationInteractiveMissingWordPayload {
  expectedEn: string
  ipa: string
  zh: string
  reason?: string
}

export interface GenerationInteractiveMapPayload {
  version: 1
  status: "processing" | "success" | "partial" | "failed" | "skipped"
  imageWidth: number
  imageHeight: number
  source: {
    ocr: "paddleocr" | "none"
    ocrVersion?: string | null
    matcher:
      | "llm"
      | "rules"
      | "vision"
      | "rules_and_llm"
      | "llm_and_vision"
      | "rules_and_vision"
      | "none"
    matchedAt: string
    requestId?: string | null
  }
  words: GenerationInteractiveWordPayload[]
  extraWords: GenerationInteractiveExtraWordPayload[]
  missingWords: GenerationInteractiveMissingWordPayload[]
  diagnostics?: {
    ocrItemCount: number
    matchedCount: number
    extraCount: number
    missingCount: number
    qualityScore?: number
    qualityFlags?: string[]
    bubbleCount?: number
    bubbleMatchedCount?: number
    visionUsed?: boolean
    warnings?: string[]
    errorMessage?: string
  }
}

export interface GenerationInteractiveDisplayWordPayload {
  expectedEn: string
  status: 1 | 2
  correctedEn: string
  ipa: string
  zh: string
  hotspotBox: NormalizedBox
  ocrIds: string[]
  audioUrl: string
}

export interface GenerationInteractiveDisplayMapPayload {
  version?: 1
  status?: "success" | "partial" | "failed" | "skipped"
  imageWidth: number
  imageHeight: number
  words: GenerationInteractiveDisplayWordPayload[]
}

export type PublicAudioCardInteractiveMapStatus =
  | GenerationInteractiveMapPayload["status"]
  | "none"

export interface PublicAudioCardPayload {
  generationNo: string
  status: GenerationStatus
  title: string
  topic: string
  imageUrl: string | null
  inviteCode?: string | null
  interactiveMapStatus?: PublicAudioCardInteractiveMapStatus
  interactiveMap?: GenerationInteractiveDisplayMapPayload | null
}

export interface ExpandedScene {
  scene: {
    en: string
    zh: string
    description: string
  }
  words: WordItem[]
}

export interface GenerateImageAttempt {
  upstream: ImageGenerationUpstream
  attempt: number
  ok: boolean
  model: string
  requestId?: string | null
  status?: number
  contentType?: string | null
  error?: string | null
  durationMs?: number
  endpoint?: string
  requestedCount?: number
  returnedCount?: number
  requestMode?: "generation" | "edit" | "chat" | "native" | string | null
  referenceImageCount?: number | null
}

export interface AdminGenerationAttemptSummary {
  upstream?: ImageGenerationUpstream | string | null
  attempt?: number | null
  ok: boolean
  model?: string | null
  status?: number | null
  contentType?: string | null
  error?: string | null
  durationMs?: number | null
  requestedCount?: number | null
  returnedCount?: number | null
  requestMode?: string | null
  referenceImageCount?: number | null
}

export interface SuperadminGenerationAttemptDiagnostics
  extends AdminGenerationAttemptSummary {
  endpoint?: string | null
  requestId?: string | null
}

export interface GenerateImageResponse {
  imageUrl: string
  requestId?: string | null
  provider: ImageProvider
  model: string
  prompt?: string
  aspectRatio?: ImageAspectRatio
  requestedSize?: string | null
  warning?: string | null
  upstream?: ImageGenerationUpstream
  attempts?: GenerateImageAttempt[]
}

export interface GeneratedImageItem {
  imageUrl: string
  upstreamImageIndex: number
  revisedPrompt?: string | null
}

export interface GenerateImagesResponse {
  images: GeneratedImageItem[]
  requestId?: string | null
  provider: ImageProvider
  model: string
  prompt?: string
  aspectRatio?: ImageAspectRatio
  requestedSize?: string | null
  requestedCount: number
  returnedCount: number
  warning?: string | null
  upstream?: ImageGenerationUpstream
  attempts?: GenerateImageAttempt[]
}

export interface GenerationBatchCreateItem {
  topic?: string
  prompt?: string
  generationType?: GenerationType
  style?: CardStyle
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
}

export interface GenerationVariantItemPayload {
  id?: string
  generationNo: string
  variantGroupNo?: string | null
  variantIndex: number
  variantCount: number
  title?: string
  generationType?: GenerationType | string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  imageUrl: string | null
  cost: number
  status: GenerationStatus
  watermarkEnabled: boolean
  qualityStatus?: GenerationQualityStatus | string
  billingMode?: GenerationBillingMode | string
  regenerationIndex?: number
  interactiveMap?: GenerationInteractiveMapPayload | null
  errorMessage?: string | null
  downloadFileName?: string | null
  createdAt: string
  updatedAt: string
}

export interface GenerationVariantGroupPayload {
  id?: string
  variantGroupNo: string
  title?: string
  generationType?: GenerationType | string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  status: GenerationVariantGroupStatus
  variantCount: number
  successCount: number
  failedCount: number
  processingCount: number
  queuedCount: number
  totalCostCredits: number
  refundedCredits: number
  createdAt: string
  updatedAt: string
  items: GenerationVariantItemPayload[]
}

export interface GenerationBatchExportPayload {
  id?: string
  exportNo: string
  batchNo?: string
  status: GenerationBatchExportStatus
  mode?: GenerationBatchExportMode | string
  fileUrl?: string | null
  fileSize?: number | null
  itemCount: number
  watermarkEnabled?: boolean
  watermarkVersion?: number | null
  errorMessage?: string | null
  createdAt: string
  updatedAt: string
}

export interface GenerationBatchItemPayload {
  id?: string
  generationNo: string
  batchIndex: number
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  variantTotalCostCredits?: number | null
  title?: string
  generationType?: GenerationType | string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  imageUrl: string | null
  cost: number
  status: GenerationStatus
  watermarkEnabled: boolean
  qualityStatus?: GenerationQualityStatus | string
  billingMode?: GenerationBillingMode | string
  regenerationIndex?: number
  interactiveMap?: GenerationInteractiveMapPayload | null
  errorMessage?: string | null
  downloadFileName?: string | null
  createdAt: string
  updatedAt: string
}

export interface GenerationBatchTopicGroupPayload {
  id?: string
  batchIndex: number
  title?: string
  generationType?: GenerationType | string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  status: GenerationVariantGroupStatus
  variantGroupNo: string
  variantCount: number
  selectedGenerationNo?: string | null
  successCount: number
  failedCount: number
  processingCount: number
  queuedCount: number
  totalCostCredits: number
  refundedCredits: number
  items: GenerationVariantItemPayload[]
}

export interface GenerationFeedbackCasePayload {
  id: string
  caseNo: string
  rootGenerationId: string
  latestGenerationId?: string | null
  topic: string
  normalizedTopic: string
  sceneKey: string
  promptHash?: string | null
  style: string
  provider: StoredImageProvider | string
  aspectRatio: string
  status: GenerationFeedbackCaseStatus | string
  autoRegenerationAttemptCount: number
  autoRegenerationSuccessCount: number
  maxAutoRegenerations: number
  refundedCredits: number
  refundedAt?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  notifyChannel?: string | null
  notifyStatus?: string | null
  followupNote?: string | null
  createdAt: string
  updatedAt: string
  lastReportedAt?: string | null
  resolvedAt?: string | null
  closedAt?: string | null
}

export interface GenerationFeedbackEventPayload {
  id: string
  eventNo: string
  caseNo?: string
  caseId: string
  reportedGenerationId: string
  createdGenerationId?: string | null
  eventType: string
  feedbackRound: number
  problemType?: GenerationFeedbackProblemType | string | null
  problemNote?: string | null
  imageUrlSnapshot?: string | null
  topicSnapshot: string
  promptSnapshot?: string | null
  generateResultSummary?: Record<string, unknown> | null
  provider?: StoredImageProvider | string | null
  model?: string | null
  upstream?: ImageGenerationUpstream | string | null
  requestId?: string | null
  createdAt: string
}

export interface GenerationBatchPayload {
  id?: string
  batchNo: string
  title: string
  generationType?: GenerationType | string
  style: CardStyle | string
  provider?: StoredImageProvider
  watermarkEnabled: boolean
  status: GenerationBatchStatus
  topicCount?: number
  variantCount?: number
  totalVariantCount?: number
  availableTopicCount?: number
  unavailableTopicCount?: number
  selectedImageCount?: number
  totalCount: number
  queuedCount: number
  processingCount: number
  successCount: number
  failedCount: number
  totalCostCredits: number
  refundedCredits: number
  createdAt: string
  updatedAt: string
  startedAt?: string | null
  completedAt?: string | null
  latestExport?: GenerationBatchExportPayload | null
  items: GenerationBatchItemPayload[]
  topicGroups?: GenerationBatchTopicGroupPayload[]
}

export type UserGenerationBatchItemPayload = GenerationBatchItemPayload
export type UserGenerationBatchTopicGroupPayload = GenerationBatchTopicGroupPayload
export type UserGenerationBatchExportPayload = GenerationBatchExportPayload
export type UserGenerationBatchPayload = GenerationBatchPayload

export interface UserGenerationPayload {
  generationNo: string
  title: string
  generationType?: GenerationType | string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider | string | null
  imageUrl: string | null
  cost: number
  status: GenerationStatus | string
  errorMessage?: string | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  variantTotalCostCredits?: number | null
  batchIndex?: number | null
  qualityStatus?: GenerationQualityStatus | string
  regenerationIndex?: number
  watermarkEnabled: boolean
  interactiveMap?: GenerationInteractiveMapPayload | null
  downloadFileName?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface UserGenerationFeedbackCasePayload {
  caseNo: string
  topic: string
  style: string
  provider: StoredImageProvider | string
  aspectRatio: string
  status: GenerationFeedbackCaseStatus | string
  autoRegenerationAttemptCount: number
  autoRegenerationSuccessCount: number
  maxAutoRegenerations: number
  refundedCredits: number
  refundedAt?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  notifyChannel?: string | null
  notifyStatus?: string | null
  followupNote?: string | null
  createdAt: string
  updatedAt: string
  lastReportedAt?: string | null
  resolvedAt?: string | null
  closedAt?: string | null
}

export interface UserGenerationQualityFeedbackResponse {
  case: UserGenerationFeedbackCasePayload
  nextAction: "regenerating" | "contact_required" | "already_processing"
  generation: UserGenerationPayload | null
  didRefund: boolean
}
