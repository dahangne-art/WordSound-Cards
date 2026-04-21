import { DEFAULT_IMAGE_PROVIDER, getGenerationCost } from "@/lib/packages"

export const REGISTER_GIFT_CREDITS = 50
export const SESSION_TTL_DAYS = 7
export const ORDER_EXPIRE_MINUTES = 30
export const DEFAULT_PROVIDER = DEFAULT_IMAGE_PROVIDER
export const DEFAULT_GENERATION_COST = getGenerationCost(DEFAULT_PROVIDER)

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
