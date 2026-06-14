export type SuperadminMetrics = {
  totalCustomers: number
  totalUsers: number
  totalAdmins: number
  activeUsers: number
  disabledUsers: number
  todayNewUsers: number
  totalRevenueFen: number
  todayRevenueFen: number
  totalOrders: number
  paidOrders: number
  abnormalOrders: number
  totalGenerations: number
  successGenerations: number
  failedGenerations: number
  processingGenerations: number
  todayGenerations: number
  todayGenerationUsers: number
  zeroCostGenerations: number
  giftCreditsIssued: number
  giftGenerationCapacity: number
  dailyLoginGiftIssuedCredits: number
  dailyLoginGiftExpiredCredits: number
  todayActiveUsers: number
  activeVipUsers: number
  expiredVipUsers: number
  freeUsers: number
  recentlyActiveUsers: number
  totalAvailableCredits: number
  totalRechargedCredits: number
  totalConsumedCredits: number
}

export type SuperadminUserUsage = {
  userId: string
  userNo: string
  email: string
  name: string | null
  role: string
  status: string
  vipTier: string
  vipExpireAt: string | null
  isVipActive: boolean
  registeredAt: string
  lastLoginAt: string | null
  lastSeenAt: string | null
  recentActivityAt: string
  wallet: {
    availableCredits: number
    dailyGiftCredits: number
    longTermCredits: number
    dailyGiftDate: string | null
    totalRechargedCredits: number
    totalConsumedCredits: number
  }
  orders: {
    totalOrders: number
    paidOrders: number
    paidAmountFen: number
    lastPaidAt: string | null
  }
  generations: {
    total: number
    success: number
    failed: number
    processing: number
    totalCostCredits: number
    lastGeneratedAt: string | null
  }
}

export type SuperadminRecentOrder = {
  id: string
  orderNo: string
  userId: string
  email: string
  orderType: string
  status: string
  amountFen: number
  payChannel: string
  createdAt: string
  paidAt: string | null
}

export type SuperadminRecentGeneration = {
  id: string
  generationNo: string
  userId: string
  email: string
  topic: string
  style: string
  provider: string
  costCredits: number
  status: string
  imageUrl: string | null
  errorMessage: string | null
  createdAt: string
}

export type SuperadminOverview = {
  metrics: SuperadminMetrics
  users: SuperadminUserUsage[]
  recentOrders: SuperadminRecentOrder[]
  recentGenerations: SuperadminRecentGeneration[]
  recentFailedGenerations: SuperadminRecentGeneration[]
  generatedAt: string
}

export type SuperadminUserSort = "recent" | "revenue" | "generations"
