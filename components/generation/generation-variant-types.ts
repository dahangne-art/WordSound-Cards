"use client"

import type { GenerationStatus, StoredImageProvider } from "@/types/generator"

export type GenerationVariantPanelItem = {
  id?: string
  generationNo: string
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  topic: string
  style?: string
  provider?: StoredImageProvider | string | null
  imageUrl: string | null
  cost: number
  status: GenerationStatus
  watermarkEnabled?: boolean
  qualityStatus?: string
  errorMessage?: string | null
  downloadFileName?: string | null
  createdAt?: string
  updatedAt?: string
}
