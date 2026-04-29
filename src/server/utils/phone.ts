export function compactPhoneInput(phone: string) {
  return phone.trim().replace(/[\s-]/g, "")
}

function stripChinaCountryCode(phone: string) {
  if (phone.startsWith("+86")) return phone.slice(3)
  if (phone.startsWith("0086")) return phone.slice(4)
  if (phone.startsWith("86") && phone.length === 13) return phone.slice(2)
  return phone
}

export function normalizeChinaMobilePhone(phone: string) {
  const normalized = stripChinaCountryCode(compactPhoneInput(phone))

  if (!/^1[3-9]\d{9}$/.test(normalized)) {
    throw new Error("请输入有效的中国大陆手机号")
  }

  return normalized
}

export function normalizePhoneForLookup(phone: string) {
  const compact = compactPhoneInput(phone)
  const normalized = stripChinaCountryCode(compact)

  return /^1[3-9]\d{9}$/.test(normalized) ? normalized : compact
}
