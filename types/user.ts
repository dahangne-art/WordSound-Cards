import type { GenerationStatus, StoredImageProvider } from "@/types/generator"

export type WatermarkSettings = {
  institutionName: string
  logoUrl: string | null
  enabled: boolean
  opacity: number
  version: number
  updatedAt?: string | null
}

export type User = {
  id: string
  email: string
  phone?: string | null
  name: string
  role: "user" | "admin"
  status: "active" | "disabled"
  vipTier: "free" | "vip" | "super"
  vipExpireAt?: string | null
  createdAt: string
  updatedAt: string
  lastLoginAt?: string | null
  watermark: WatermarkSettings
}

export type GenerationRecord = {
  id: string
  generationNo?: string
  userId: string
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
  createdAt: string
}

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
