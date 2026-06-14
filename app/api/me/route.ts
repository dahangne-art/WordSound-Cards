import { getCurrentUserRecord } from "@/src/server/auth/session"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import { grantDailyLoginGiftIfNeeded } from "@/src/server/services/daily-login-gift-service"
import { getQrDownloadEntitlement } from "@/src/server/services/user-feature-usage-service"
import { getSafeUserProfile } from "@/src/server/services/user-service"
import { fail, ok } from "@/src/server/utils/http"

export async function GET() {
  const user = await getCurrentUserRecord()
  if (!user || user.status !== "active") {
    return fail("请先登录", 401)
  }

  const localMode = isOpenSourceSingleUserMode() && isLocalAppConfigured()
  const dailyGift = localMode
    ? {
        granted: false,
        expiredCredits: 0,
        grantedCredits: 0,
        dailyGiftDate: null,
      }
    : await grantDailyLoginGiftIfNeeded(user.id)
  const profile = await getSafeUserProfile(user.id)
  const qrDownload = await getQrDownloadEntitlement(user)
  return ok(
    {
      user: profile
        ? {
            ...profile,
            localMode,
            featureUsage: {
              qrDownload,
            },
          }
        : profile,
      localMode,
      dailyGift,
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}
