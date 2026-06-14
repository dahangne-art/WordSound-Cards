export const APP_TIME_ZONE = "Asia/Shanghai"
export const SQL_TIME_ZONE = "+08:00"

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000

function pad2(value: number) {
  return String(value).padStart(2, "0")
}

function pad3(value: number) {
  return String(value).padStart(3, "0")
}

function formatShiftedDateTime(date: Date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate(),
  )} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(
    date.getUTCSeconds(),
  )}.${pad3(date.getUTCMilliseconds())}`
}

export function toBeijingSqlDateTime(date = new Date()) {
  return formatShiftedDateTime(new Date(date.getTime() + BEIJING_OFFSET_MS))
}

export function nowIso() {
  return toBeijingSqlDateTime()
}

export function todayBeijingDate(date = new Date()) {
  return toBeijingSqlDateTime(date).slice(0, 10)
}

export function startOfTodaySql(date = new Date()) {
  const beijingDate = new Date(date.getTime() + BEIJING_OFFSET_MS)
  return `${beijingDate.getUTCFullYear()}-${pad2(
    beijingDate.getUTCMonth() + 1,
  )}-${pad2(beijingDate.getUTCDate())} 00:00:00.000`
}

function normalizeFractionalSeconds(value: string) {
  return value.replace(
    /\.(\d{1,6})(?=([zZ]|[+-]\d{2}:\d{2})?$)/,
    (_, fraction: string) => `.${fraction.padEnd(3, "0").slice(0, 3)}`,
  )
}

export function parseStoredDateTime(value: string) {
  const normalized = value.trim()
  if (!normalized) return new Date(Number.NaN)

  const isoLike = normalizeFractionalSeconds(normalized.replace(" ", "T"))
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(isoLike)) {
    return new Date(isoLike)
  }

  return new Date(`${isoLike}${SQL_TIME_ZONE}`)
}

export function toClientDateTime(value?: string | null) {
  if (!value) return null

  const date = parseStoredDateTime(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

export function isPastTime(value?: string | null) {
  if (!value) return false

  const timestamp = parseStoredDateTime(value).getTime()
  return Number.isFinite(timestamp) && timestamp <= Date.now()
}

export function isFutureTime(value?: string | null) {
  if (!value) return false

  const timestamp = parseStoredDateTime(value).getTime()
  return Number.isFinite(timestamp) && timestamp > Date.now()
}

export function minutesFromNow(minutes: number) {
  return toBeijingSqlDateTime(new Date(Date.now() + minutes * 60 * 1000))
}

export function daysFromNow(days: number) {
  return toBeijingSqlDateTime(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
}

export function daysFrom(value: string | Date, days: number) {
  const base = typeof value === "string" ? parseStoredDateTime(value) : value
  return toBeijingSqlDateTime(
    new Date(base.getTime() + days * 24 * 60 * 60 * 1000),
  )
}

export function compactBeijingDate(date = new Date()) {
  return toBeijingSqlDateTime(date).slice(0, 10).replace(/\D/g, "")
}

export function beijingYearMonth(date = new Date()) {
  const value = toBeijingSqlDateTime(date)
  return {
    year: value.slice(0, 4),
    month: value.slice(5, 7),
  }
}

export const parseStoredUtcDateTime = parseStoredDateTime
