import "server-only"

import crypto from "node:crypto"

const SETUP_TEST_TOKEN_TTL_MS = 15 * 60 * 1000

export type SetupTestFingerprintInput = {
  imageBaseUrl: string
  imageApiKey: string
  imageModel: string
  textBaseUrl: string
  textApiKey: string
  textModel: string
}

function setupTokenSecret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.AUTH_SECRET ||
    "dancikapian-local-setup-dev-secret"
  )
}

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex")
}

function sign(value: string) {
  return crypto.createHmac("sha256", setupTokenSecret()).update(value).digest("hex")
}

function encodeJson(value: unknown) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url")
}

function decodeJson<T>(value: string): T | null {
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T
  } catch {
    return null
  }
}

export function setupTestFingerprint(input: SetupTestFingerprintInput) {
  return sha256(
    JSON.stringify({
      imageBaseUrl: input.imageBaseUrl.replace(/\/+$/, ""),
      imageApiKeyHash: sha256(input.imageApiKey.trim()),
      imageModel: input.imageModel.trim(),
      textBaseUrl: input.textBaseUrl.replace(/\/+$/, ""),
      textApiKeyHash: sha256(input.textApiKey.trim()),
      textModel: input.textModel.trim(),
    }),
  )
}

export function createSetupTestToken(input: SetupTestFingerprintInput) {
  const payload = encodeJson({
    fp: setupTestFingerprint(input),
    iat: Date.now(),
  })
  return `${payload}.${sign(payload)}`
}

export function verifySetupTestToken(
  token: string | undefined,
  input: SetupTestFingerprintInput,
) {
  if (!token) return false

  const [payload, signature] = token.split(".")
  if (!payload || !signature) return false
  if (sign(payload) !== signature) return false

  const parsed = decodeJson<{ fp?: string; iat?: number }>(payload)
  if (!parsed?.fp || !parsed.iat) return false
  if (Date.now() - parsed.iat > SETUP_TEST_TOKEN_TTL_MS) return false

  return parsed.fp === setupTestFingerprint(input)
}
