"use client"

import type {
  GenerationType,
  GenerationInteractiveMapPayload,
  GenerationStatus,
  StoredImageProvider,
} from "@/types/generator"

export type GenerationVariantPanelItem = {
  id?: string
  generationNo: string
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  generationType?: GenerationType | string
  title?: string
  topic: string
  style?: string
  provider?: StoredImageProvider | string | null
  imageUrl: string | null
  cost: number
  status: GenerationStatus
  watermarkEnabled?: boolean
  qualityStatus?: string
  interactiveMap?: GenerationInteractiveMapPayload | null
  errorMessage?: string | null
  downloadFileName?: string | null
  createdAt?: string
  updatedAt?: string
}
