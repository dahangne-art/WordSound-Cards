import "server-only"

import { and, count, desc, eq, like } from "drizzle-orm"

import { REGISTER_GIFT_CREDITS } from "@/src/server/config/business"
import { hashPassword, verifyPassword } from "@/src/server/auth/password"
import { revokeAllSessionsForUser } from "@/src/server/auth/session"
import { db } from "@/src/server/db"
import { users } from "@/src/server/db/schema"
import { createUserNo } from "@/src/server/utils/id"
import {
  normalizeChinaMobilePhone,
  normalizePhoneForLookup,
} from "@/src/server/utils/phone"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso } from "@/src/server/utils/time"
import { applyWalletChange, ensureWallet, getWalletSummary } from "@/src/server/services/wallet-service"
import { markDailyLoginGiftHandledForToday } from "@/src/server/services/daily-login-gift-service"
import { normalizeVipState } from "@/src/server/services/membership-service"
import {
  applyInvitationOnRegister,
  createOwnedInvitationCode,
  createUniqueInviteCode,
} from "@/src/server/services/invitation-service"

const userReadColumns = {
  id: users.id,
  userNo: users.userNo,
  inviteCode: users.inviteCode,
  invitedByUserId: users.invitedByUserId,
  invitedByInviteCodeId: users.invitedByInviteCodeId,
  email: users.email,
  phone: users.phone,
  passwordHash: users.passwordHash,
  name: users.name,
  avatarUrl: users.avatarUrl,
  role: users.role,
  status: users.status,
  institutionName: users.institutionName,
  watermarkLogoUrl: users.watermarkLogoUrl,
  watermarkEnabled: users.watermarkEnabled,
  watermarkOpacity: users.watermarkOpacity,
  watermarkVersion: users.watermarkVersion,
  watermarkUpdatedAt: users.watermarkUpdatedAt,
  vipTier: users.vipTier,
  vipExpireAt: users.vipExpireAt,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
}

export function normalizeLoginIdentifier(identifier: string) {
  const normalized = identifier.trim()
  if (normalized.includes("@")) {
    return normalized.toLowerCase()
  }

  return normalizePhoneForLookup(normalized)
}

export async function getUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase()
  const [user] = await db
    .select(userReadColumns)
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1)
  return user ?? null
}

async function getUserByNormalizedPhone(normalizedPhone: string) {
  const [user] = await db
    .select(userReadColumns)
    .from(users)
    .where(eq(users.phone, normalizedPhone))
    .limit(1)
  return user ?? null
}

export async function getUserByPhone(phone: string) {
  return getUserByNormalizedPhone(normalizeChinaMobilePhone(phone))
}

export async function getUserByLoginIdentifier(identifier: string) {
  const normalized = normalizeLoginIdentifier(identifier)
  if (!normalized) return null

  if (normalized.includes("@")) {
    return getUserByEmail(normalized)
  }

  return getUserByNormalizedPhone(normalized)
}

export async function getUserById(userId: number) {
  const [user] = await db
    .select(userReadColumns)
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  return user ?? null
}

export async function createUser(input: {
  email: string
  phone?: string | null
  password: string
  name?: string | null
  inviteCode?: string | null
  clientIp?: string | null
}) {
  const normalizedEmail = input.email.trim().toLowerCase()
  const normalizedPhone = input.phone
    ? normalizeChinaMobilePhone(input.phone) || null
    : null
  const existing = await getUserByEmail(normalizedEmail)
  if (existing) {
    throw new Error("邮箱已注册，请直接登录")
  }
  if (normalizedPhone) {
    const existingPhone = await getUserByPhone(normalizedPhone)
    if (existingPhone) {
      throw new Error("手机号已注册，请直接登录")
    }
  }

  const now = nowIso()

  const result = await db.transaction(async (tx) => {
    const ownedInviteCode = await createUniqueInviteCode(tx)

    await tx.insert(users).values({
      userNo: createUserNo(),
      inviteCode: ownedInviteCode,
      email: normalizedEmail,
      phone: normalizedPhone,
      passwordHash: hashPassword(input.password),
      name: input.name?.trim() || normalizedEmail.split("@")[0] || "用户",
      avatarUrl: null,
      role: "user",
      status: "active",
      institutionName: null,
      watermarkLogoUrl: null,
      watermarkEnabled: 0,
      watermarkOpacity: 35,
      watermarkVersion: 1,
      watermarkUpdatedAt: null,
      vipTier: "free",
      vipExpireAt: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    })

    const [created] = await tx
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1)

    if (!created) {
      throw new Error("注册失败")
    }

    await createOwnedInvitationCode(tx, {
      ownerUserId: created.id,
      code: ownedInviteCode,
      now,
    })

    await ensureWallet(created.id, tx)
    await applyWalletChange(tx, {
      userId: created.id,
      changeType: "register_gift",
      direction: "in",
      credits: REGISTER_GIFT_CREDITS,
      remark: "注册赠送 AI 点",
    })
    await markDailyLoginGiftHandledForToday(created.id, tx)

    const invitationResult = await applyInvitationOnRegister(tx, {
      inviteCode: input.inviteCode,
      inviteeUserId: created.id,
      inviteeEmail: normalizedEmail,
      clientIp: input.clientIp ?? null,
    })

    return {
      ...created,
      inviteCode: ownedInviteCode,
      invitationResult,
    }
  })

  return result
}

export async function authenticateUser(input: {
  account: string
  password: string
}) {
  const user = await getUserByLoginIdentifier(input.account)
  if (!user || !verifyPassword(input.password, user.passwordHash)) {
    throw new Error("账号或密码不正确")
  }

  if (user.status !== "active") {
    throw new Error("账号已被禁用")
  }

  await db
    .update(users)
    .set({
      lastLoginAt: nowIso(),
      updatedAt: nowIso(),
    })
    .where(eq(users.id, user.id))

  const refreshed = await getUserById(user.id)
  if (!refreshed) {
    throw new Error("登录失败")
  }
  return refreshed
}

export async function resetUserPasswordByPhone(input: {
  phone: string
  newPassword: string
}) {
  const normalizedPhone = normalizeChinaMobilePhone(input.phone)
  const user = await getUserByNormalizedPhone(normalizedPhone)
  if (!user || user.status !== "active") {
    throw new Error("验证码不正确或已过期")
  }

  await db
    .update(users)
    .set({
      passwordHash: hashPassword(input.newPassword),
      updatedAt: nowIso(),
    })
    .where(eq(users.id, user.id))

  await revokeAllSessionsForUser(user.id)
}

function serializeWatermarkConfig(user: NonNullable<Awaited<ReturnType<typeof getUserById>>>) {
  return {
    institutionName: user.institutionName ?? "",
    logoUrl: user.watermarkLogoUrl ?? null,
    enabled: Boolean(user.watermarkEnabled),
    opacity: user.watermarkOpacity ?? 35,
    version: user.watermarkVersion ?? 1,
    updatedAt: user.watermarkUpdatedAt ?? null,
  }
}

export async function getSafeUserProfile(userId: number) {
  const user = await getUserById(userId)
  if (!user) return null
  const wallet = await getWalletSummary(user.id)
  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })

  return {
    id: String(user.id),
    email: user.email,
    phone: user.phone ?? null,
    inviteCode: user.inviteCode ?? null,
    invitedByUserId:
      user.invitedByUserId === null ? null : String(user.invitedByUserId),
    name: user.name ?? user.email.split("@")[0] ?? "用户",
    role: user.role,
    status: user.status,
    vipTier: membership.vipTier,
    vipExpireAt: membership.vipExpireAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
    watermark: serializeWatermarkConfig(user),
    wallet,
  }
}

export async function listAdminUsers(filters?: {
  email?: string
  role?: string
  status?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []

  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.role?.trim()) {
    conditions.push(eq(users.role, filters.role))
  }
  if (filters?.status?.trim()) {
    conditions.push(eq(users.status, filters.status))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(pageSize)
      .offset(offset),
    db.select({ total: count() }).from(users).where(where),
  ])

  const mapped = await Promise.all(
    rows.map(async (user) => ({
      ...(await getSafeUserProfile(user.id)),
    })),
  )

  return {
    items: mapped,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function updateUserStatus(userId: number, status: "active" | "disabled") {
  await db
    .update(users)
    .set({
      status,
      updatedAt: nowIso(),
    })
    .where(eq(users.id, userId))
}
