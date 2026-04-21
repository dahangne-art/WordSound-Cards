export function nowIso() {
  return new Date().toISOString().slice(0, 23).replace("T", " ")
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
