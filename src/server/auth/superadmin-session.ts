import "server-only"

import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"

import { cookies } from "next/headers"

const DEFAULT_PASSWORD_SHA256 =
  "5bb5ece31085711b2928e59264e1b67f3215ab9a84ee3fb78a9ea402ced39b06"
const DEFAULT_COOKIE_NAME = "superadmin_session"
const SESSION_TTL_SECONDS = 8 * 60 * 60

type SuperadminSessionPayload = {
  role: "superadmin"
  iat: number
  exp: number
  nonce: string
}

export const superadminNoStoreHeaders = {
  "Cache-Control": "no-store",
}

function getPasswordHash() {
  return (
    process.env.SUPERADMIN_PASSWORD_SHA256?.trim() || DEFAULT_PASSWORD_SHA256
  )
}

function getSessionSecret() {
  const dedicatedSecret = process.env.SUPERADMIN_SESSION_SECRET?.trim()
  if (dedicatedSecret) return dedicatedSecret

  const appSecret = process.env.SESSION_SECRET?.trim()
  if (appSecret) return `superadmin:${appSecret}`

  return "superadmin-dev-session-secret-change-before-production"
}

function getCookieName() {
  return (
    process.env.SUPERADMIN_SESSION_COOKIE_NAME?.trim() || DEFAULT_COOKIE_NAME
  )
}

function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

function safeEqualString(a: string, b: string) {
  const aBuffer = Buffer.from(a)
  const bBuffer = Buffer.from(b)

  if (aBuffer.length !== bBuffer.length) {
    return false
  }

  return timingSafeEqual(aBuffer, bBuffer)
}

function signPayload(encodedPayload: string) {
  return createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url")
}

function encodePayload(payload: SuperadminSessionPayload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
}

function decodePayload(encodedPayload: string) {
  const parsed = JSON.parse(
    Buffer.from(encodedPayload, "base64url").toString("utf8"),
  ) as Partial<SuperadminSessionPayload>

  if (
    parsed.role !== "superadmin" ||
    typeof parsed.iat !== "number" ||
    typeof parsed.exp !== "number" ||
    typeof parsed.nonce !== "string"
  ) {
    return null
  }

  return parsed as SuperadminSessionPayload
}

function createSignedToken() {
  const now = Math.floor(Date.now() / 1000)
  const payload = encodePayload({
    role: "superadmin",
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    nonce: randomBytes(16).toString("base64url"),
  })
  const signature = signPayload(payload)

  return `${payload}.${signature}`
}

function verifySignedToken(token: string) {
  const [encodedPayload, signature, extra] = token.split(".")
  if (!encodedPayload || !signature || extra) return null

  const expectedSignature = signPayload(encodedPayload)
  if (!safeEqualString(signature, expectedSignature)) return null

  try {
    const payload = decodePayload(encodedPayload)
    if (!payload) return null
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function isValidSuperadminPassword(password: string) {
  const normalized = password.trim()
  if (normalized.length !== 32) return false

  const expectedHash = getPasswordHash()
  if (!/^[a-f0-9]{64}$/i.test(expectedHash)) return false

  const actualHash = sha256Hex(normalized)
  return safeEqualString(actualHash, expectedHash.toLowerCase())
}

export async function createSuperadminSession() {
  const token = createSignedToken()
  const cookieStore = await cookies()

  cookieStore.set(getCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  })
}

export async function clearSuperadminSession() {
  const cookieStore = await cookies()
  cookieStore.delete(getCookieName())
}

export async function getSuperadminSession() {
  const cookieStore = await cookies()
  const token = cookieStore.get(getCookieName())?.value
  if (!token) return null

  return verifySignedToken(token)
}

export async function requireSuperadmin() {
  const session = await getSuperadminSession()
  if (!session) {
    throw new Error("SUPERADMIN_UNAUTHORIZED")
  }

  return session
}
