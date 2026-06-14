import { requireUser } from "@/src/server/auth/session"
import { env } from "@/src/server/env"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { blockCommercialFeatureInLocalMode } from "@/src/server/utils/local-mode-response"

function getOrigin(value?: string | null) {
  if (!value) return null

  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

function resolveRedirectUrl(request: Request, rawRedirect: string | null) {
  const requestUrl = new URL(request.url)
  const appBaseUrl = new URL(env.APP_BASE_URL)
  const appBaseOrigin = appBaseUrl.origin
  const allowedOrigins = new Set(
    [requestUrl.origin, appBaseOrigin].filter((origin): origin is string =>
      Boolean(origin),
    ),
  )

  const redirectUrl = rawRedirect?.trim()
    ? new URL(rawRedirect, appBaseOrigin)
    : new URL("/dashboard/recharge", appBaseOrigin)

  if (!allowedOrigins.has(redirectUrl.origin)) {
    throw new Error("非法微信授权回跳地址")
  }

  redirectUrl.protocol = appBaseUrl.protocol
  redirectUrl.hostname = appBaseUrl.hostname
  redirectUrl.port = appBaseUrl.port
  redirectUrl.searchParams.delete("code")
  redirectUrl.searchParams.delete("state")
  return redirectUrl.toString()
}

export async function GET(request: Request) {
  try {
    const localModeResponse = blockCommercialFeatureInLocalMode()
    if (localModeResponse) return localModeResponse

    await requireUser()

    if (!env.WX_APP_ID) {
      throw new Error("微信 AppID 未配置")
    }

    const { searchParams } = new URL(request.url)
    const redirectUri = resolveRedirectUrl(request, searchParams.get("redirect"))
    const oauthParams = new URLSearchParams({
      appid: env.WX_APP_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "snsapi_base",
      state: "wechat_pay",
    })

    return ok(
      {
        oauthUrl: `https://open.weixin.qq.com/connect/oauth2/authorize?${oauthParams.toString()}#wechat_redirect`,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}
