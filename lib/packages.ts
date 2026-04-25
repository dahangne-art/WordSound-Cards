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

export const MIN_GENERATION_COST = Math.min(
  ...Object.values(IMAGE_GENERATION_COSTS),
)

export const MAX_GENERATION_COST = Math.max(
  ...Object.values(IMAGE_GENERATION_COSTS),
)

export function getGenerationCost(provider: ImageProvider) {
  return IMAGE_GENERATION_COSTS[provider]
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
