import type { CreditPackage } from "@/types/user"
import type { ImageProvider } from "@/types/generator"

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
    id: "jimeng",
    label: "豆包 · 即梦",
    model: "jimeng-4.5-4k",
    priceLabel: "0.2 元 / 次",
    description: "成本更低，适合批量出图",
  },
  {
    id: "gemini",
    label: "Gemini",
    model: "gemini-3.1-flash-image-preview",
    priceLabel: "0.5 元 / 次",
    description: "当前已验证可返回图片链接",
  },
]

export const IMAGE_GENERATION_COSTS: Record<ImageProvider, number> = {
  jimeng: 2,
  gemini: 5,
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

export function getImageProviderLabel(provider?: ImageProvider | null) {
  if (provider === "jimeng") return "豆包 · 即梦"
  if (provider === "gemini") return "Gemini"
  return "未记录模型"
}

export function formatGenerationRange(balance: number) {
  const min = Math.floor(balance / MAX_GENERATION_COST)
  const max = Math.floor(balance / MIN_GENERATION_COST)

  return min === max ? `${max}` : `${min}-${max}`
}

export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: "starter",
    name: "体验包",
    credits: 100,
    amount: 9,
    description: "适合试跑 20-50 张教学插画",
  },
  {
    id: "standard",
    name: "标准包",
    credits: 500,
    amount: 39,
    bonus: 50,
    popular: true,
    description: "额外赠送 50 credits，适合持续创作 110-275 张",
  },
  {
    id: "pro",
    name: "专业包",
    credits: 2000,
    amount: 129,
    bonus: 300,
    description: "额外赠送 300 credits，适合团队批量生成 460-1150 张",
  },
]
