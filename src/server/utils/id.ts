import crypto from "node:crypto"

import { toBeijingSqlDateTime } from "@/src/server/utils/time"

const HUMAN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

export function createRandomToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString("hex")
}

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex")
}

export function createPrefixedNo(prefix: string) {
  const stamp = toBeijingSqlDateTime().replace(/\D/g, "").slice(0, 14)
  const rand = crypto.randomInt(1000, 9999)
  return `${prefix}${stamp}${rand}`
}

export function createHumanCode(length = 8) {
  let code = ""
  for (let i = 0; i < length; i += 1) {
    const index = crypto.randomInt(0, HUMAN_CODE_ALPHABET.length)
    code += HUMAN_CODE_ALPHABET[index]
  }
  return code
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

export function createGenerationVariantGroupNo() {
  return createPrefixedNo("VGR")
}

export function createGenerationBatchNo() {
  return createPrefixedNo("BAT")
}

export function createGenerationBatchExportNo() {
  return createPrefixedNo("BEX")
}

export function createGenerationFeedbackCaseNo() {
  return createPrefixedNo("GFC")
}

export function createGenerationFeedbackEventNo() {
  return createPrefixedNo("GFE")
}

export function createInvitationRecordNo() {
  return createPrefixedNo("INV")
}

export function createInvitationRebateRecordNo() {
  return createPrefixedNo("IRB")
}

export function createRedemptionRecordNo() {
  return createPrefixedNo("RDM")
}

export function createLedgerNo() {
  return createPrefixedNo("LED")
}

export function createMembershipGrantNo() {
  return createPrefixedNo("MGR")
}

export function createAnnouncementNo() {
  return createPrefixedNo("ANN")
}
