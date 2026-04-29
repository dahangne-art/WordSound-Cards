import { getCurrentUserRecord } from "@/src/server/auth/session"
import { getQrDownloadEntitlement } from "@/src/server/services/user-feature-usage-service"
import { getSafeUserProfile } from "@/src/server/services/user-service"
import { fail, ok } from "@/src/server/utils/http"

export async function GET() {
  const user = await getCurrentUserRecord()
  if (!user || user.status !== "active") {
    return fail("请先登录", 401)
  }

  const profile = await getSafeUserProfile(user.id)
  const qrDownload = await getQrDownloadEntitlement(user)
  return ok(
    {
      user: profile
        ? {
            ...profile,
            featureUsage: {
              qrDownload,
            },
          }
        : profile,
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}
