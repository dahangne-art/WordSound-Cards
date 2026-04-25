export function nowIso() {
  return new Date().toISOString().slice(0, 23).replace("T", " ")
}

export function parseStoredUtcDateTime(value: string) {
  const normalized = value.trim()
  if (!normalized) return new Date(Number.NaN)

  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(normalized)) {
    return new Date(normalized)
  }

  return new Date(normalized.replace(" ", "T") + "Z")
}

export function toClientDateTime(value?: string | null) {
  if (!value) return null

  const date = parseStoredUtcDateTime(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

export function isPastTime(value?: string | null) {
  if (!value) return false

  const timestamp = parseStoredUtcDateTime(value).getTime()
  return Number.isFinite(timestamp) && timestamp <= Date.now()
}

export function isFutureTime(value?: string | null) {
  if (!value) return false

  const timestamp = parseStoredUtcDateTime(value).getTime()
  return Number.isFinite(timestamp) && timestamp > Date.now()
}

export function minutesFromNow(minutes: number) {
  return new Date(Date.now() + minutes * 60 * 1000)
    .toISOString()
    .slice(0, 23)
    .replace("T", " ")
}

export function daysFromNow(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 23)
    .replace("T", " ")
}

export function daysFrom(value: string | Date, days: number) {
  const base = typeof value === "string" ? parseStoredUtcDateTime(value) : value
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 23)
    .replace("T", " ")
}
