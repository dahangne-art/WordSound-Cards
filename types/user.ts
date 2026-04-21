import type { ImageProvider } from "@/types/generator"

export type User = {
  id: string
  email: string
  name: string
  role: "user" | "admin"
  status: "active" | "disabled"
  createdAt: string
  updatedAt: string
  lastLoginAt?: string | null
}

export type GenerationRecord = {
  id: string
  generationNo?: string
  userId: string
  topic: string
  style: string
  provider?: ImageProvider
  imageUrl: string | null
  cost: number // credits
  status: "success" | "failed" | "processing"
  errorMessage?: string | null
  createdAt: string
}

export type RechargeRecord = {
  id: string
  orderNo?: string
  userId: string
  packageId: string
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
