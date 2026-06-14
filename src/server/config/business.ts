import { DEFAULT_IMAGE_PROVIDER, getGenerationCost } from "@/lib/packages"
import {
  CREDIT_UNIT_PRICE_FEN,
  CUSTOM_RECHARGE_MAX_CREDITS,
  CUSTOM_RECHARGE_MIN_CREDITS,
  DAILY_LOGIN_GIFT_CREDITS,
  GENERATION_COST_CREDITS,
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
  REGISTER_GIFT_CREDITS,
  VIP_MONTHLY_DURATION_DAYS,
  VIP_MONTHLY_GENERATION_COUNT,
  VIP_MONTHLY_GIFT_CREDITS,
  VIP_MONTHLY_PRICE_FEN,
} from "@/lib/pricing"

export const SESSION_TTL_DAYS = 7
export const ORDER_EXPIRE_MINUTES = 30
export const DEFAULT_PROVIDER = DEFAULT_IMAGE_PROVIDER
export const DEFAULT_GENERATION_COST = getGenerationCost(DEFAULT_PROVIDER)
export const DEFAULT_INVITEE_REWARD_CREDITS = REGISTER_GIFT_CREDITS
export const DEFAULT_INVITER_REWARD_CREDITS = 24
export const LEGACY_DEFAULT_INVITER_REWARD_CREDITS = 8
export const INVITER_RECHARGE_REBATE_RATE_BPS = 2000
export {
  CREDIT_UNIT_PRICE_FEN,
  CUSTOM_RECHARGE_MAX_CREDITS,
  CUSTOM_RECHARGE_MIN_CREDITS,
  DAILY_LOGIN_GIFT_CREDITS,
  GENERATION_COST_CREDITS,
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
  REGISTER_GIFT_CREDITS,
  VIP_MONTHLY_DURATION_DAYS,
  VIP_MONTHLY_GENERATION_COUNT,
  VIP_MONTHLY_GIFT_CREDITS,
  VIP_MONTHLY_PRICE_FEN,
}

export const DEFAULT_PACKAGE_SEED = [
  {
    packageCode: "starter_1990",
    name: "入门包",
    priceFen: 1990,
    credits: 100,
    bonusCredits: 0,
    description: "适合轻度使用",
    isPopular: 0,
    sortOrder: 10,
  },
  {
    packageCode: "pro_4990",
    name: "进阶包",
    priceFen: 4990,
    credits: 300,
    bonusCredits: 30,
    description: "常用推荐套餐",
    isPopular: 1,
    sortOrder: 20,
  },
  {
    packageCode: "max_9900",
    name: "高频包",
    priceFen: 9900,
    credits: 700,
    bonusCredits: 100,
    description: "适合高频生成",
    isPopular: 0,
    sortOrder: 30,
  },
] as const

export const DEFAULT_MEMBERSHIP_PLAN_SEED = [
  {
    planCode: "vip_monthly_1800",
    name: "VIP 月卡",
    tier: "vip",
    priceFen: VIP_MONTHLY_PRICE_FEN,
    durationDays: VIP_MONTHLY_DURATION_DAYS,
    description: `18 元/月，赠送 ${VIP_MONTHLY_GIFT_CREDITS} AI 点，约 ${VIP_MONTHLY_GENERATION_COUNT} 次生图，并解锁机构水印。`,
    isPopular: 1,
    sortOrder: 10,
  },
] as const
