export const REGISTER_GIFT_CREDITS = 24
export const DAILY_LOGIN_GIFT_CREDITS = 8
export const GENERATION_COST_CREDITS = 8
export const LAYER_DEMO_IMAGE_COST_CREDITS = 8
export const LAYER_DEMO_VIDEO_COST_CREDITS = 50
export const CREDIT_UNIT_PRICE_FEN = 10
export const CUSTOM_RECHARGE_MIN_CREDITS = GENERATION_COST_CREDITS
export const CUSTOM_RECHARGE_MAX_CREDITS = 100000
export const VIP_MONTHLY_PRICE_FEN = 1800
export const VIP_MONTHLY_DURATION_DAYS = 30
export const VIP_MONTHLY_GIFT_CREDITS = 200
export const VIP_MONTHLY_GENERATION_COUNT = Math.floor(
  VIP_MONTHLY_GIFT_CREDITS / GENERATION_COST_CREDITS,
)

export function creditsToFen(credits: number) {
  return credits * CREDIT_UNIT_PRICE_FEN
}

export function creditsToGenerationCount(credits: number) {
  return Math.floor(credits / GENERATION_COST_CREDITS)
}
