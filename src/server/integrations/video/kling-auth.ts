import "server-only"

import { createHmac } from "node:crypto"

export class KlingConfigError extends Error {
  exposeMessage: string

  constructor(message: string, exposeMessage = "可灵 API 未配置，已使用本地转场兜底") {
    super(message)
    this.name = "KlingConfigError"
    this.exposeMessage = exposeMessage
  }
}

function base64Url(input: Buffer | string) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
}

function readEnv(name: string, fallback = "") {
  const value = process.env[name]?.trim()
  return value || fallback
}

function normalizeKlingDuration(value: string) {
  const parsed = Number.parseInt(value, 10)
  if (parsed === 10) return 10
  return 5
}

export function readKlingConfig() {
  const baseUrl = readEnv("KLING_BASE_URL", "https://api-beijing.klingai.com")
  const endpoint = readEnv("KLING_VIDEO_ENDPOINT", "omni")
  return {
    accessKey: readEnv("KLING_ACCESS_KEY"),
    secretKey: readEnv("KLING_SECRET_KEY"),
    baseUrl,
    fallbackBaseUrls: readEnv("KLING_FALLBACK_BASE_URLS", "https://api-singapore.klingai.com")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== baseUrl),
    endpoint: endpoint === "image2video" ? "image2video" : "omni",
    model:
      endpoint === "image2video"
        ? readEnv("KLING_IMAGE_TO_VIDEO_MODEL", "kling-v1-6")
        : readEnv("KLING_OMNI_VIDEO_MODEL", "kling-video-o1"),
    mode: readEnv("KLING_VIDEO_MODE", "pro"),
    duration: normalizeKlingDuration(readEnv("KLING_VIDEO_DURATION", "5")),
    timeoutMs:
      Number.parseInt(readEnv("KLING_VIDEO_TIMEOUT_MS", "600000"), 10) || 600_000,
    pollIntervalMs:
      Number.parseInt(readEnv("KLING_POLL_INTERVAL_MS", "5000"), 10) || 5_000,
  }
}

export function assertKlingConfig() {
  const config = readKlingConfig()
  if (!config.accessKey || !config.secretKey) {
    throw new KlingConfigError("missing_kling_credentials")
  }
  return config
}

export function createKlingJwt() {
  const config = assertKlingConfig()
  const nowSeconds = Math.floor(Date.now() / 1000)
  const header = {
    alg: "HS256",
    typ: "JWT",
  }
  const payload = {
    iss: config.accessKey,
    exp: nowSeconds + 1800,
    nbf: nowSeconds - 5,
  }
  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(
    JSON.stringify(payload),
  )}`
  const signature = createHmac("sha256", config.secretKey)
    .update(unsigned)
    .digest()
  return `${unsigned}.${base64Url(signature)}`
}

export function createKlingHeaders() {
  return {
    Authorization: `Bearer ${createKlingJwt()}`,
    "Content-Type": "application/json",
  }
}
