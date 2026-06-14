import "server-only"

import { isOpenSourceSingleUserMode } from "@/src/server/config/local-app-settings"
import { fail } from "@/src/server/utils/http"

const LOCAL_MODE_COMMERCIAL_MESSAGE =
  "本地开源单用户模式不启用充值、会员、邀请或兑换功能"

export function blockCommercialFeatureInLocalMode(
  message = LOCAL_MODE_COMMERCIAL_MESSAGE,
) {
  if (!isOpenSourceSingleUserMode()) return null

  return fail(message, 403, undefined, {
    headers: { "Cache-Control": "no-store" },
  })
}
