const APP_TIME_ZONE = "Asia/Shanghai"
const SQL_TIME_ZONE = "+08:00"

const dateTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: APP_TIME_ZONE,
  hour12: false,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
})

function normalizeFractionalSeconds(value: string) {
  return value.replace(
    /\.(\d{1,6})(?=([zZ]|[+-]\d{2}:\d{2})?$)/,
    (_, fraction: string) => `.${fraction.padEnd(3, "0").slice(0, 3)}`,
  )
}

export function parseAppDateTime(value: string) {
  const normalized = value.trim()
  if (!normalized) return new Date(Number.NaN)

  const isoLike = normalizeFractionalSeconds(normalized.replace(" ", "T"))
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(isoLike)) {
    return new Date(isoLike)
  }

  return new Date(`${isoLike}${SQL_TIME_ZONE}`)
}

function getBeijingDateTimeParts(date: Date) {
  return Object.fromEntries(
    dateTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", string>
}

export function formatDateTime(iso: string) {
  const d = parseAppDateTime(iso)
  if (Number.isNaN(d.getTime())) return iso

  const parts = getBeijingDateTimeParts(d)
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function formatRelative(iso: string) {
  const d = parseAppDateTime(iso)
  const diff = Date.now() - d.getTime()
  const s = Math.floor(diff / 1000)
  if (s < 60) return "刚刚"
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  const day = Math.floor(h / 24)
  if (day < 30) return `${day} 天前`
  return formatDateTime(iso)
}

export function isTodayInAppTimeZone(value: string) {
  const date = parseAppDateTime(value)
  if (Number.isNaN(date.getTime())) return false

  const target = getBeijingDateTimeParts(date)
  const today = getBeijingDateTimeParts(new Date())
  return (
    target.year === today.year &&
    target.month === today.month &&
    target.day === today.day
  )
}

export function clientNowSqlDateTime() {
  const parts = getBeijingDateTimeParts(new Date())
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}.000`
}

export function formatCurrency(amount: number) {
  return `¥${amount.toFixed(2)}`
}

export function formatGenerationCharge(cost: number, status: string) {
  if (status === "success") {
    return `-${cost}`
  }

  if (status === "failed") {
    return "已退回"
  }

  if (status === "queued") {
    return "已预扣"
  }

  return "生成中"
}
