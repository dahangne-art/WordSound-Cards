export function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatRelative(iso: string) {
  const d = new Date(iso)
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
