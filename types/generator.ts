export type CardStyle = "scene" | "cross-section" | "cartoon"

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

export type ImageProvider = (typeof IMAGE_PROVIDER_VALUES)[number]
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIO_VALUES)[number]
export type StoredImageProvider = ImageProvider | "jimeng"
export type ImageGenerationUpstream =
  | "openai_1024"
  | "ithnik_gemini"
  | "ithnik_openai"
  | "justicewonderful"
export type GenerationStatus = "queued" | "processing" | "success" | "failed"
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

export function isImageProvider(value: unknown): value is ImageProvider {
  return value === "gemini" || value === "openai"
}

export const DEFAULT_IMAGE_ASPECT_RATIO: ImageAspectRatio = "16:9"

export function isImageAspectRatio(value: unknown): value is ImageAspectRatio {
  return IMAGE_ASPECT_RATIO_VALUES.some((item) => item === value)
}

export interface WordItem {
  en: string
  ipa: string
  zh: string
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

export interface GenerationBatchCreateItem {
  topic: string
  style?: CardStyle
  provider?: ImageProvider
  aspectRatio?: ImageAspectRatio
}

export interface GenerationBatchExportPayload {
  id: string
  exportNo: string
  batchNo?: string
  status: GenerationBatchExportStatus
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
  id: string
  generationNo: string
  batchIndex: number
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  upstream?: ImageGenerationUpstream
  model?: string
  attempts?: GenerateImageAttempt[]
  imageUrl: string | null
  cost: number
  status: GenerationStatus
  watermarkEnabled: boolean
  errorMessage?: string | null
  downloadFileName?: string | null
  createdAt: string
  updatedAt: string
}

export interface GenerationBatchPayload {
  id: string
  batchNo: string
  title: string
  style: CardStyle | string
  provider?: StoredImageProvider
  watermarkEnabled: boolean
  status: GenerationBatchStatus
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
}
