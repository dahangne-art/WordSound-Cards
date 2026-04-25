import "server-only"

import { and, desc, eq, like } from "drizzle-orm"

import { REGISTER_GIFT_CREDITS } from "@/src/server/config/business"
import { hashPassword, verifyPassword } from "@/src/server/auth/password"
import { db } from "@/src/server/db"
import { users } from "@/src/server/db/schema"
import { createUserNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import { applyWalletChange, ensureWallet, getWalletSummary } from "@/src/server/services/wallet-service"
import { normalizeVipState } from "@/src/server/services/membership-service"

export async function getUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase()
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1)
  return user ?? null
}

export async function getUserByPhone(phone: string) {
  const normalized = phone.trim()
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.phone, normalized))
    .limit(1)
  return user ?? null
}

export async function getUserById(userId: number) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  return user ?? null
}

export async function createUser(input: {
  email: string
  phone?: string | null
  password: string
  name?: string | null
}) {
  const normalizedEmail = input.email.trim().toLowerCase()
  const normalizedPhone = input.phone?.trim() || null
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
    await tx.insert(users).values({
      userNo: createUserNo(),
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

    await ensureWallet(created.id, tx)
    await applyWalletChange(tx, {
      userId: created.id,
      changeType: "register_gift",
      direction: "in",
      credits: REGISTER_GIFT_CREDITS,
      remark: "注册赠送积分",
    })

    return created
  })

  return result
}

export async function authenticateUser(input: {
  email: string
  password: string
}) {
  const user = await getUserByEmail(input.email)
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
  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = (page - 1) * pageSize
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

  const rows = await db
    .select()
    .from(users)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(pageSize)
    .offset(offset)

  const mapped = await Promise.all(
    rows.map(async (user) => ({
      ...(await getSafeUserProfile(user.id)),
    })),
  )

  return mapped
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
