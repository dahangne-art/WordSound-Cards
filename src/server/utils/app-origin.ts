import { env } from "@/src/server/env"

function firstHeaderValue(value: string | null) {
  return value?.split(",")[0]?.trim() || null
}

function normalizeOrigin(value: string | null | undefined) {
  const raw = value?.trim()
  if (!raw) return null

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`

  try {
    const url = new URL(withProtocol)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (!url.hostname) return null
    return url.origin
  } catch {
    return null
  }
}

function isLocalOrigin(origin: string) {
  try {
    const { hostname } = new URL(origin)
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname === "::1" ||
      hostname === "[::1]" ||
      hostname.endsWith(".localhost")
    )
  } catch {
    return false
  }
}

function parseForwardedHeader(value: string | null) {
  const first = value?.split(",")[0]
  if (!first) return {}

  return first.split(";").reduce<{ host?: string; proto?: string }>(
    (result, part) => {
      const [rawKey, ...rawValueParts] = part.trim().split("=")
      const key = rawKey?.trim().toLowerCase()
      const rawValue = rawValueParts.join("=").trim()
      const value = rawValue.replace(/^"|"$/g, "")
      const lowerValue = value.toLowerCase()

      if (key === "host" && value) {
        result.host = value
      }

      if (key === "proto" && (lowerValue === "http" || lowerValue === "https")) {
        result.proto = lowerValue
      }

      return result
    },
    {},
  )
}

function hostToOrigin(host: string | null, proto: string | null, requestUrl: URL) {
  if (!host) return null

  const scheme =
    proto ||
    (requestUrl.protocol === "https:" ? "https" : null) ||
    (host.includes("localhost") || host.startsWith("127.") ? "http" : "https")

  return normalizeOrigin(`${scheme}://${host}`)
}

export function getPublicAppOrigin(request: Request) {
  const requestUrl = new URL(request.url)
  const forwarded = parseForwardedHeader(request.headers.get("forwarded"))
  const rawForwardedProto =
    forwarded.proto || firstHeaderValue(request.headers.get("x-forwarded-proto"))
  const normalizedForwardedProto = rawForwardedProto?.toLowerCase()
  const forwardedProto =
    normalizedForwardedProto === "http" || normalizedForwardedProto === "https"
      ? normalizedForwardedProto
      : null
  const forwardedHost =
    forwarded.host || firstHeaderValue(request.headers.get("x-forwarded-host"))
  const host = firstHeaderValue(request.headers.get("host"))

  const requestOrigins = [
    hostToOrigin(forwardedHost, forwardedProto, requestUrl),
    normalizeOrigin(request.headers.get("origin")),
    normalizeOrigin(request.headers.get("referer")),
    hostToOrigin(host, forwardedProto, requestUrl),
    normalizeOrigin(requestUrl.origin),
  ].filter((origin): origin is string => Boolean(origin))

  const configuredOrigin = normalizeOrigin(env.APP_BASE_URL)
  const publicRequestOrigin = requestOrigins.find((origin) => !isLocalOrigin(origin))

  if (publicRequestOrigin) return publicRequestOrigin
  if (configuredOrigin && !isLocalOrigin(configuredOrigin)) return configuredOrigin

  return requestOrigins[0] || configuredOrigin || "http://localhost:3000"
}
