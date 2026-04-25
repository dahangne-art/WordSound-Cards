import crypto from "node:crypto"

export function createRandomToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString("hex")
}

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex")
}

export function createPrefixedNo(prefix: string) {
  const stamp = new Date()
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 14)
  const rand = crypto.randomInt(1000, 9999)
  return `${prefix}${stamp}${rand}`
}

export function createUserNo() {
  return createPrefixedNo("USR")
}

export function createOrderNo() {
  return createPrefixedNo("ORD")
}

export function createPaymentNo() {
  return createPrefixedNo("PAY")
}

export function createGenerationNo() {
  return createPrefixedNo("GEN")
}

export function createGenerationBatchNo() {
  return createPrefixedNo("BAT")
}

export function createGenerationBatchExportNo() {
  return createPrefixedNo("BEX")
}

export function createLedgerNo() {
  return createPrefixedNo("LED")
}

export function createMembershipGrantNo() {
  return createPrefixedNo("MGR")
}
