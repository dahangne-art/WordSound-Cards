import { apiFetch } from "@/lib/api-client"

const WECHAT_OPENID_STORAGE_KEY = "wechat_pay_openid"

export type WechatJsapiPayParams = {
  appId: string
  timeStamp: string
  nonceStr: string
  package: string
  signType: "MD5" | "RSA"
  paySign: string
}

type WeixinJSBridgeLike = {
  invoke(
    name: "getBrandWCPayRequest",
    params: WechatJsapiPayParams,
    callback: (result: { err_msg?: string }) => void,
  ): void
}

declare global {
  interface Window {
    WeixinJSBridge?: WeixinJSBridgeLike
  }
}

export function isWechatBrowser() {
  if (typeof navigator === "undefined") return false
  return /micromessenger/i.test(navigator.userAgent)
}

function getStoredOpenid() {
  if (typeof window === "undefined") return null
  return window.sessionStorage.getItem(WECHAT_OPENID_STORAGE_KEY)
}

function stripWechatOauthParams(url: string) {
  const nextUrl = new URL(url)
  nextUrl.searchParams.delete("code")
  nextUrl.searchParams.delete("state")
  return nextUrl.toString()
}

function getWechatOauthCode() {
  if (typeof window === "undefined") return null
  return new URL(window.location.href).searchParams.get("code")
}

async function exchangeWechatCodeForOpenid(code: string) {
  const data = await apiFetch<{ openid: string }>("/api/payments/wechat/openid", {
    method: "POST",
    body: JSON.stringify({ code }),
  })

  window.sessionStorage.setItem(WECHAT_OPENID_STORAGE_KEY, data.openid)
  window.history.replaceState(
    null,
    document.title,
    stripWechatOauthParams(window.location.href),
  )
  return data.openid
}

export async function cacheWechatPayOpenidFromUrl() {
  if (!isWechatBrowser()) return null

  const stored = getStoredOpenid()
  if (stored) return stored

  const code = getWechatOauthCode()
  if (!code) return null

  return exchangeWechatCodeForOpenid(code)
}

export async function getWechatPayOpenidOrRedirect() {
  const stored = getStoredOpenid()
  if (stored) return stored

  const code = getWechatOauthCode()
  if (code) {
    return exchangeWechatCodeForOpenid(code)
  }

  const redirect = stripWechatOauthParams(window.location.href)
  const data = await apiFetch<{ oauthUrl: string }>(
    `/api/payments/wechat/oauth-url?redirect=${encodeURIComponent(redirect)}`,
  )
  window.location.assign(data.oauthUrl)
  return null
}

function waitForWeixinJSBridge() {
  if (window.WeixinJSBridge) {
    return Promise.resolve(window.WeixinJSBridge)
  }

  return new Promise<WeixinJSBridgeLike>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error("微信支付组件未就绪，请在微信内重新打开页面"))
    }, 5000)

    document.addEventListener(
      "WeixinJSBridgeReady",
      () => {
        window.clearTimeout(timer)
        if (window.WeixinJSBridge) {
          resolve(window.WeixinJSBridge)
        } else {
          reject(new Error("微信支付组件未就绪，请在微信内重新打开页面"))
        }
      },
      { once: true },
    )
  })
}

export async function invokeWechatJsapiPay(params: WechatJsapiPayParams) {
  const bridge = await waitForWeixinJSBridge()

  return new Promise<void>((resolve, reject) => {
    bridge.invoke("getBrandWCPayRequest", params, (result) => {
      const message = result.err_msg || ""
      if (message.includes(":ok")) {
        resolve()
        return
      }

      if (message.includes(":cancel")) {
        reject(new Error("微信支付已取消"))
        return
      }

      reject(new Error(message || "微信支付未完成"))
    })
  })
}
