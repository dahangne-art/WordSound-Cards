export function fenToYuan(amountFen: number) {
  return Number((amountFen / 100).toFixed(2))
}

export function yuanToFen(amountYuan: number) {
  return Math.round(amountYuan * 100)
}
