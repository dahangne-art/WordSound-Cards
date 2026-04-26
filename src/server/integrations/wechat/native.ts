import "server-only"

import crypto from "node:crypto"
import https from "node:https"

import { env, getWechatMode, isWechatPaymentConfigured } from "@/src/server/env"
import { parseStoredDateTime } from "@/src/server/utils/time"

const WECHAT_API_BASE = "https://api.mch.weixin.qq.com"
const WECHAT_OAUTH_BASE = "https://api.weixin.qq.com"
const WECHAT_REQUEST_TIMEOUT_MS = 15_000

type NativeOrderInput = {
  description: string
  outTradeNo: string
  amountFen: number
  clientIp: string
  timeExpire?: string | null
  attach?: string | null
}

type JsapiOrderInput = NativeOrderInput & {
  openid: string
}

export type NativeOrderResult = {
  codeUrl: string
  prepayId: string | null
  mode: "v2" | "v3"
  raw: Record<string, unknown>
}

export type WechatJsapiPayParams = {
  appId: string
  timeStamp: string
  nonceStr: string
  package: string
  signType: "MD5" | "RSA"
  paySign: string
}

export type JsapiOrderResult = {
  prepayId: string
  payParams: WechatJsapiPayParams
  mode: "v2" | "v3"
  raw: Record<string, unknown>
}

type WechatNotifyResource = {
  algorithm: string
  ciphertext: string
  associated_data: string
  nonce: string
  original_type: string
}

type DecryptedWechatNotify = {
  id: string
  create_time: string
  event_type: string
  resource_type: string
  resource: WechatNotifyResource
  summary: string
}

function formatUtcTime(value: string) {
  return parseStoredDateTime(value).toISOString()
}

function buildNonceStr() {
  return crypto.randomBytes(16).toString("hex")
}

function buildV2TimeExpire(value: string) {
  const date = new Date(parseStoredDateTime(value).getTime() + 8 * 60 * 60 * 1000)
  const pad = (part: number) => String(part).padStart(2, "0")
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join("")
}

function buildMessage(method: string, urlPath: string, timestamp: string, nonce: string, body: string) {
  return `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`
}

function signMessage(message: string) {
  if (!env.wxPrivateKeyPem) {
    throw new Error("微信支付私钥未配置")
  }

  const signer = crypto.createSign("RSA-SHA256")
  signer.update(message)
  signer.end()
  return signer.sign(env.wxPrivateKeyPem, "base64")
}

function buildAuthorization(method: string, urlPath: string, body: string) {
  if (!env.WX_MCH_ID || !env.WX_SERIAL_NO) {
    throw new Error("微信支付商户参数未配置")
  }

  const timestamp = Math.floor(Date.now() / 1000).toString()
  const nonce = crypto.randomBytes(16).toString("hex")
  const signature = signMessage(buildMessage(method, urlPath, timestamp, nonce, body))

  return `WECHATPAY2-SHA256-RSA2048 mchid="${env.WX_MCH_ID}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${env.WX_SERIAL_NO}",signature="${signature}"`
}

function parseJsonSafely<T>(text: string) {
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

function getWechatErrorMessage(data: Record<string, unknown> | null) {
  if (!data) return null

  const candidates = [
    data.message,
    data.code,
    data.detail,
    data.err_code_des,
    data.err_code,
  ]

  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }
  }

  return null
}

async function wechatFetch<T>(
  method: "POST" | "GET",
  urlPath: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const bodyText = body ? JSON.stringify(body) : ""
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), WECHAT_REQUEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(`${WECHAT_API_BASE}${urlPath}`, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: buildAuthorization(method, urlPath, bodyText),
      },
      body: bodyText || undefined,
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`微信支付请求超时 (${WECHAT_REQUEST_TIMEOUT_MS}ms)`)
    }

    throw error
  } finally {
    clearTimeout(timeout)
  }

  const rawText = await response.text()
  const data = parseJsonSafely<T>(rawText)
  if (!response.ok || !data) {
    const detail =
      getWechatErrorMessage(data as Record<string, unknown> | null) || rawText.trim() || null
    throw new Error(
      `微信支付请求失败 (${response.status})${detail ? `: ${detail}` : ""}`,
    )
  }

  return data
}

export async function createWechatNativeOrder(
  input: NativeOrderInput,
): Promise<NativeOrderResult> {
  if (!isWechatPaymentConfigured()) {
    throw new Error("微信支付参数未配置完整")
  }

  if (getWechatMode() === "v2") {
    return createWechatNativeOrderV2(input)
  }

  const payload = {
    appid: env.WX_APP_ID,
    mchid: env.WX_MCH_ID,
    description: input.description.slice(0, 127),
    out_trade_no: input.outTradeNo,
    notify_url: env.wxNotifyUrl,
    ...(input.timeExpire ? { time_expire: formatUtcTime(input.timeExpire) } : {}),
    ...(input.attach ? { attach: input.attach } : {}),
    amount: {
      total: input.amountFen,
      currency: "CNY",
    },
    scene_info: {
      payer_client_ip: input.clientIp || "127.0.0.1",
    },
  }

  const result = await wechatFetch<{ code_url: string; prepay_id?: string }>(
    "POST",
    "/v3/pay/transactions/native",
    payload,
  )

  return {
    codeUrl: result.code_url,
    prepayId: result.prepay_id ?? null,
    mode: "v3",
    raw: result as Record<string, unknown>,
  }
}

export async function createWechatJsapiOrder(
  input: JsapiOrderInput,
): Promise<JsapiOrderResult> {
  if (!isWechatPaymentConfigured()) {
    throw new Error("微信支付参数未配置完整")
  }

  if (!input.openid.trim()) {
    throw new Error("微信 JSAPI 支付缺少 openid")
  }

  if (getWechatMode() === "v2") {
    return createWechatJsapiOrderV2(input)
  }

  const payload = {
    appid: env.WX_APP_ID,
    mchid: env.WX_MCH_ID,
    description: input.description.slice(0, 127),
    out_trade_no: input.outTradeNo,
    notify_url: env.wxNotifyUrl,
    ...(input.timeExpire ? { time_expire: formatUtcTime(input.timeExpire) } : {}),
    ...(input.attach ? { attach: input.attach } : {}),
    amount: {
      total: input.amountFen,
      currency: "CNY",
    },
    payer: {
      openid: input.openid,
    },
    scene_info: {
      payer_client_ip: input.clientIp || "127.0.0.1",
    },
  }

  const result = await wechatFetch<{ prepay_id: string }>(
    "POST",
    "/v3/pay/transactions/jsapi",
    payload,
  )

  if (!result.prepay_id) {
    throw new Error("微信支付下单成功但未返回 prepay_id")
  }

  return {
    prepayId: result.prepay_id,
    payParams: buildJsapiPayParamsV3(result.prepay_id),
    mode: "v3",
    raw: result as Record<string, unknown>,
  }
}

function verifyWechatSignature(input: {
  timestamp: string
  nonce: string
  body: string
  signature: string
}) {
  if (!env.wxPlatformCertPem) {
    throw new Error("微信支付平台证书未配置")
  }

  const verifier = crypto.createVerify("RSA-SHA256")
  verifier.update(`${input.timestamp}\n${input.nonce}\n${input.body}\n`)
  verifier.end()
  return verifier.verify(env.wxPlatformCertPem, input.signature, "base64")
}

function decryptWechatResource(resource: WechatNotifyResource) {
  if (!env.WX_API_V3_KEY) {
    throw new Error("微信支付 APIv3 Key 未配置")
  }

  const cipherText = Buffer.from(resource.ciphertext, "base64")
  const authTag = cipherText.subarray(cipherText.length - 16)
  const encrypted = cipherText.subarray(0, cipherText.length - 16)
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    Buffer.from(env.WX_API_V3_KEY),
    Buffer.from(resource.nonce),
  )

  decipher.setAAD(Buffer.from(resource.associated_data))
  decipher.setAuthTag(authTag)

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
  return JSON.parse(decrypted.toString("utf8")) as Record<string, unknown>
}

export function verifyAndDecryptWechatNotify(input: {
  headers: Headers
  rawBody: string
}) {
  const signature = input.headers.get("wechatpay-signature")
  const timestamp = input.headers.get("wechatpay-timestamp")
  const nonce = input.headers.get("wechatpay-nonce")

  if (!signature || !timestamp || !nonce) {
    throw new Error("微信支付回调头缺失")
  }

  const verified = verifyWechatSignature({
    signature,
    timestamp,
    nonce,
    body: input.rawBody,
  })

  if (!verified) {
    throw new Error("微信支付回调验签失败")
  }

  const notify = JSON.parse(input.rawBody) as DecryptedWechatNotify
  const resource = decryptWechatResource(notify.resource)

  return {
    verified,
    notify,
    resource,
  }
}

function createV2Sign(params: Record<string, string>, mchKey: string) {
  const stringA = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&")
  const stringSignTemp = `${stringA}&key=${mchKey}`
  return crypto.createHash("md5").update(stringSignTemp, "utf8").digest("hex").toUpperCase()
}

function buildXml(params: Record<string, string>) {
  return `<xml>${Object.entries(params)
    .map(([key, value]) => `<${key}><![CDATA[${value}]]></${key}>`)
    .join("")}</xml>`
}

function parseXml(xml: string) {
  const result: Record<string, string> = {}
  const cdataRegex = /<([^>]+)><!\[CDATA\[(.*?)\]\]><\/\1>/g
  let match: RegExpExecArray | null
  while ((match = cdataRegex.exec(xml)) !== null) {
    result[match[1]!] = match[2]!
  }
  const textRegex = /<([^>]+)>([^<]+)<\/\1>/g
  while ((match = textRegex.exec(xml)) !== null) {
    if (!result[match[1]!]) {
      result[match[1]!] = match[2]!
    }
  }
  return result
}

function postWechatV2UnifiedOrder(xml: string) {
  const options = {
    hostname: "api.mch.weixin.qq.com",
    port: 443,
    path: "/pay/unifiedorder",
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "Content-Length": Buffer.byteLength(xml),
    },
  }

  return new Promise<string>((resolve, reject) => {
    const req = https.request(options, (res) => {
      const chunks: Buffer[] = []
      res.on("data", (chunk) => chunks.push(chunk))
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    })
    req.on("error", reject)
    req.setTimeout(WECHAT_REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error(`微信支付请求超时 (${WECHAT_REQUEST_TIMEOUT_MS}ms)`))
    })
    req.write(xml)
    req.end()
  })
}

async function createWechatNativeOrderV2(
  input: NativeOrderInput,
): Promise<NativeOrderResult> {
  if (!env.WX_APP_ID || !env.WX_MCH_ID || !env.WX_MCH_KEY) {
    throw new Error("微信支付 v2 参数未配置完整")
  }

  const totalFee = input.amountFen
  if (!totalFee || totalFee <= 0) {
    throw new Error("支付金额不合法")
  }

  const params: Record<string, string> = {
    appid: env.WX_APP_ID,
    mch_id: env.WX_MCH_ID,
    nonce_str: buildNonceStr(),
    body: input.description.slice(0, 40),
    out_trade_no: input.outTradeNo,
    total_fee: String(totalFee),
    spbill_create_ip: input.clientIp || "127.0.0.1",
    notify_url: env.wxNotifyUrl,
    trade_type: "NATIVE",
    product_id: input.outTradeNo,
  }

  if (input.timeExpire) {
    params.time_expire = buildV2TimeExpire(input.timeExpire)
  }

  if (input.attach) {
    params.attach = input.attach
  }

  params.sign = createV2Sign(params, env.WX_MCH_KEY)
  const xml = buildXml(params)
  const responseXml = await postWechatV2UnifiedOrder(xml)
  const parsed = parseXml(responseXml)

  if (parsed.return_code !== "SUCCESS") {
    throw new Error(parsed.return_msg || "微信支付接口返回错误")
  }

  if (parsed.result_code !== "SUCCESS") {
    throw new Error(parsed.err_code_des || parsed.err_code || "微信支付下单失败")
  }

  if (!parsed.code_url) {
    throw new Error("微信支付下单成功但未返回二维码地址")
  }

  return {
    codeUrl: parsed.code_url,
    prepayId: parsed.prepay_id || null,
    mode: "v2",
    raw: parsed,
  }
}

async function createWechatJsapiOrderV2(
  input: JsapiOrderInput,
): Promise<JsapiOrderResult> {
  if (!env.WX_APP_ID || !env.WX_MCH_ID || !env.WX_MCH_KEY) {
    throw new Error("微信支付 v2 参数未配置完整")
  }

  const totalFee = input.amountFen
  if (!totalFee || totalFee <= 0) {
    throw new Error("支付金额不合法")
  }

  const params: Record<string, string> = {
    appid: env.WX_APP_ID,
    mch_id: env.WX_MCH_ID,
    nonce_str: buildNonceStr(),
    body: input.description.slice(0, 40),
    out_trade_no: input.outTradeNo,
    total_fee: String(totalFee),
    spbill_create_ip: input.clientIp || "127.0.0.1",
    notify_url: env.wxNotifyUrl,
    trade_type: "JSAPI",
    openid: input.openid,
  }

  if (input.timeExpire) {
    params.time_expire = buildV2TimeExpire(input.timeExpire)
  }

  if (input.attach) {
    params.attach = input.attach
  }

  params.sign = createV2Sign(params, env.WX_MCH_KEY)
  const xml = buildXml(params)
  const responseXml = await postWechatV2UnifiedOrder(xml)
  const parsed = parseXml(responseXml)

  if (parsed.return_code !== "SUCCESS") {
    throw new Error(parsed.return_msg || "微信支付接口返回错误")
  }

  if (parsed.result_code !== "SUCCESS") {
    throw new Error(parsed.err_code_des || parsed.err_code || "微信支付下单失败")
  }

  if (!parsed.prepay_id) {
    throw new Error("微信支付下单成功但未返回 prepay_id")
  }

  return {
    prepayId: parsed.prepay_id,
    payParams: buildJsapiPayParamsV2(parsed.prepay_id),
    mode: "v2",
    raw: parsed,
  }
}

function buildJsapiPayParamsV2(prepayId: string): WechatJsapiPayParams {
  if (!env.WX_APP_ID || !env.WX_MCH_KEY) {
    throw new Error("微信支付 v2 参数未配置完整")
  }

  const payParams = {
    appId: env.WX_APP_ID,
    timeStamp: Math.floor(Date.now() / 1000).toString(),
    nonceStr: buildNonceStr(),
    package: `prepay_id=${prepayId}`,
    signType: "MD5" as const,
  }

  return {
    ...payParams,
    paySign: createV2Sign(payParams, env.WX_MCH_KEY),
  }
}

function buildJsapiPayParamsV3(prepayId: string): WechatJsapiPayParams {
  if (!env.WX_APP_ID) {
    throw new Error("微信支付 AppID 未配置")
  }

  const packageValue = `prepay_id=${prepayId}`
  const payParams = {
    appId: env.WX_APP_ID,
    timeStamp: Math.floor(Date.now() / 1000).toString(),
    nonceStr: buildNonceStr(),
    package: packageValue,
    signType: "RSA" as const,
  }

  return {
    ...payParams,
    paySign: signMessage(
      `${payParams.appId}\n${payParams.timeStamp}\n${payParams.nonceStr}\n${packageValue}\n`,
    ),
  }
}

export async function getWechatOauthOpenid(code: string) {
  if (!env.WX_APP_ID || !env.WX_APP_SECRET) {
    throw new Error("微信公众号网页授权参数未配置完整")
  }

  const params = new URLSearchParams({
    appid: env.WX_APP_ID,
    secret: env.WX_APP_SECRET,
    code,
    grant_type: "authorization_code",
  })

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), WECHAT_REQUEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(`${WECHAT_OAUTH_BASE}/sns/oauth2/access_token?${params}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`微信网页授权请求超时 (${WECHAT_REQUEST_TIMEOUT_MS}ms)`)
    }

    throw error
  } finally {
    clearTimeout(timeout)
  }

  const data = (await response.json().catch(() => null)) as
    | {
        openid?: string
        scope?: string
        errcode?: number
        errmsg?: string
      }
    | null

  if (!response.ok || !data || data.errcode || !data.openid) {
    throw new Error(data?.errmsg || "微信网页授权获取 openid 失败")
  }

  return {
    openid: data.openid,
    scope: data.scope ?? null,
  }
}

function verifyWechatV2Signature(parsed: Record<string, string>) {
  if (!env.WX_MCH_KEY) {
    throw new Error("微信支付 v2 商户密钥未配置")
  }

  const { sign, ...rest } = parsed
  if (!sign) return false
  const expected = createV2Sign(rest, env.WX_MCH_KEY)
  return expected === sign
}

export function parseWechatV2Notify(rawBody: string) {
  const parsed = parseXml(rawBody)
  const verified = verifyWechatV2Signature(parsed)
  if (!verified) {
    throw new Error("微信支付 v2 回调验签失败")
  }

  return parsed
}

export function isWechatV2XmlPayload(rawBody: string) {
  return rawBody.trim().startsWith("<xml>")
}
