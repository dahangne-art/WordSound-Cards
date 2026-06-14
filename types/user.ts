import type {
  GenerationBillingMode,
  GenerationType,
  GenerationQualityStatus,
  GenerationStatus,
  GenerationVariantGroupPayload,
  StoredImageProvider,
} from "@/types/generator"

export type WatermarkSettings = {
  institutionName: string
  logoUrl: string | null
  enabled: boolean
  opacity: number
  version: number
  updatedAt?: string | null
}

export type QrDownloadUsage = {
  allowed: boolean
  usedCount: number
  limit: number | null
  remaining: number | null
  unlimited: boolean
  reason?: string
  message?: string
}

export type User = {
  id: string
  email: string
  phone?: string | null
  inviteCode?: string | null
  invitedByUserId?: string | null
  name: string
  role: "user" | "admin"
  status: "active" | "disabled"
  vipTier: "free" | "vip" | "super"
  vipExpireAt?: string | null
  createdAt: string
  updatedAt: string
  lastLoginAt?: string | null
  watermark: WatermarkSettings
  featureUsage?: {
    qrDownload?: QrDownloadUsage | null
  }
  localMode?: boolean
}

export type WalletSummary = {
  availableCredits: number
  dailyGiftCredits: number
  longTermCredits: number
  dailyGiftDate?: string | null
  totalRechargedCredits?: number
  totalConsumedCredits?: number
}

export type GenerationRecord = {
  id: string
  generationNo?: string
  userId: string
  title: string
  generationType?: GenerationType | string
  topic: string
  style: string
  provider?: StoredImageProvider
  imageUrl: string | null
  cost: number // credits
  status: GenerationStatus
  watermarkEnabled?: boolean
  errorMessage?: string | null
  batchNo?: string | null
  batchIndex?: number | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number
  variantTotalCostCredits?: number | null
  sourceGenerationId?: string | null
  rootGenerationId?: string | null
  feedbackCaseId?: string | null
  feedbackCaseNo?: string | null
  regenerationIndex?: number
  billingMode?: GenerationBillingMode | string
  qualityStatus?: GenerationQualityStatus | string
  createdAt: string
}

export type GenerationVariantGroup = GenerationVariantGroupPayload

export type RechargeRecord = {
  id: string
  orderNo?: string
  userId: string
  packageId: string | null
  packageName: string
  credits: number
  amount: number // 人民币元
  status: "success" | "pending" | "failed" | "closed" | "refunded"
  payChannel?: string | null
  paidAt?: string | null
  expiredAt?: string | null
  createdAt: string
}

export type CreditPackage = {
  id: string
  name: string
  credits: number
  amount: number // 人民币元
  bonus?: number
  popular?: boolean
  description: string
}

export type MembershipPlan = {
  id: string
  planCode: string
  name: string
  tier: "vip" | "super"
  amount: number
  giftCredits?: number
  durationDays: number
  description: string
  popular?: boolean
}
