import { GENERATION_COST_CREDITS } from "@/lib/pricing"
import type { ImageProvider, StoredImageProvider } from "@/types/generator"

export type ImageProviderOption = {
  id: ImageProvider
  label: string
  model: string
  priceLabel: string
  description: string
}

export const DEFAULT_IMAGE_PROVIDER: ImageProvider = "gemini"

export const IMAGE_PROVIDER_OPTIONS: ImageProviderOption[] = [
  {
    id: "openai",
    label: "智能线路",
    model: "gpt-image-2",
    priceLabel: `${GENERATION_COST_CREDITS} credits / 次`,
    description: "自动选择可用图片生成线路",
  },
  {
    id: "gemini",
    label: "智能线路",
    model: "gemini-3.1-flash-image-preview",
    priceLabel: `${GENERATION_COST_CREDITS} credits / 次`,
    description: "自动选择可用图片生成线路",
  },
]

export const IMAGE_GENERATION_COSTS: Record<ImageProvider, number> = {
  openai: GENERATION_COST_CREDITS,
  gemini: GENERATION_COST_CREDITS,
}

export const GENERATION_COST = IMAGE_GENERATION_COSTS[DEFAULT_IMAGE_PROVIDER]

export const BATCH_MAX_TOPICS = 20
export const BATCH_MIN_TOPICS = 2
export const BATCH_MAX_TOTAL_VARIANTS = 40

export type GenerationVariantCount = 1 | 2 | 3 | 4

export type GenerationVariantOption = {
  count: GenerationVariantCount
  label: string
  discountRate: number
  discountLabel: string
  description: string
}

export const GENERATION_VARIANT_OPTIONS: GenerationVariantOption[] = [
  {
    count: 1,
    label: "1×",
    discountRate: 1,
    discountLabel: "原价",
    description: "生成 1 张图片",
  },
  {
    count: 2,
    label: "2×",
    discountRate: 0.9,
    discountLabel: "9 折",
    description: "同一场景并行生成 2 张图片，方便挑选",
  },
  {
    count: 3,
    label: "3×",
    discountRate: 0.8,
    discountLabel: "8 折",
    description: "同一场景并行生成 3 张图片，降低偶发错误影响",
  },
  {
    count: 4,
    label: "4×",
    discountRate: 0.7,
    discountLabel: "7 折",
    description: "同一场景并行生成 4 张图片，适合重要素材挑选",
  },
]

export const MIN_GENERATION_COST = Math.min(
  ...Object.values(IMAGE_GENERATION_COSTS),
)

export const MAX_GENERATION_COST = Math.max(
  ...Object.values(IMAGE_GENERATION_COSTS),
)

export function getGenerationCost(provider: ImageProvider) {
  return IMAGE_GENERATION_COSTS[provider]
}

export function isGenerationVariantCount(
  value: unknown,
): value is GenerationVariantCount {
  return (
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4
  )
}

export function toGenerationVariantCount(value: unknown): GenerationVariantCount {
  const parsed =
    typeof value === "string" ? Number.parseInt(value, 10) : Number(value)
  if (isGenerationVariantCount(parsed)) return parsed
  return Number.isFinite(parsed) && parsed > 4 ? 4 : 1
}

export function getGenerationVariantOption(count: GenerationVariantCount) {
  return (
    GENERATION_VARIANT_OPTIONS.find((option) => option.count === count) ??
    GENERATION_VARIANT_OPTIONS[0]!
  )
}

export function getGenerationVariantTotalCost(
  provider: ImageProvider,
  count: GenerationVariantCount,
) {
  const option = getGenerationVariantOption(count)
  return Math.ceil(getGenerationCost(provider) * count * option.discountRate)
}

export function getGenerationVariantUnitCosts(
  provider: ImageProvider,
  count: GenerationVariantCount,
) {
  const totalCost = getGenerationVariantTotalCost(provider, count)
  const baseCost = Math.floor(totalCost / count)
  const remainder = totalCost % count

  return Array.from({ length: count }, (_, index) =>
    index < remainder ? baseCost + 1 : baseCost,
  )
}

export function getBatchMaxTopicsForVariantCount(
  count: GenerationVariantCount,
) {
  return Math.max(
    BATCH_MIN_TOPICS,
    Math.min(BATCH_MAX_TOPICS, Math.floor(BATCH_MAX_TOTAL_VARIANTS / count)),
  )
}

export function getGenerationBatchVariantTotalCost(
  providers: ImageProvider[],
  count: GenerationVariantCount,
) {
  return providers.reduce(
    (sum, provider) => sum + getGenerationVariantTotalCost(provider, count),
    0,
  )
}

export function getImageProviderLabel(provider?: StoredImageProvider | null) {
  if (provider === "jimeng") return "豆包 · 即梦（已下线）"
  if (provider === "openai" || provider === "gemini") return "智能线路"
  return "未记录模型"
}

export function formatGenerationRange(balance: number) {
  const min = Math.floor(balance / MAX_GENERATION_COST)
  const max = Math.floor(balance / MIN_GENERATION_COST)

  return min === max ? `${max}` : `${min}-${max}`
}
