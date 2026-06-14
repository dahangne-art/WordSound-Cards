import "server-only"

import { eq } from "drizzle-orm"

import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import { hashPassword } from "@/src/server/auth/password"
import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { users } from "@/src/server/db/schema"
import { createUniqueInviteCode } from "@/src/server/services/invitation-service"
import { ensureWallet } from "@/src/server/services/wallet-service"
import { createUserNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"

const LOCAL_USER_EMAIL =
  process.env.LOCAL_SINGLE_USER_EMAIL?.trim().toLowerCase() ||
  "local@dancikapian.local"
const LOCAL_USER_NAME = process.env.LOCAL_SINGLE_USER_NAME?.trim() || "本地用户"
const LOCAL_USER_VIP_EXPIRE_AT = "2099-12-31 23:59:59.000"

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

async function getLocalUserByEmail() {
  const [user] = await db
    .select(userReadColumns)
    .from(users)
    .where(eq(users.email, LOCAL_USER_EMAIL))
    .limit(1)
  return user ?? null
}

export async function getOrCreateLocalSingleUser() {
  if (!isOpenSourceSingleUserMode() || !isLocalAppConfigured()) return null

  await ensureDatabaseSchema()

  const existing = await getLocalUserByEmail()
  if (existing) {
    if (
      existing.status !== "active" ||
      existing.role !== "admin" ||
      existing.vipTier !== "super" ||
      existing.vipExpireAt !== LOCAL_USER_VIP_EXPIRE_AT
    ) {
      await db
        .update(users)
        .set({
          status: "active",
          role: "admin",
          vipTier: "super",
          vipExpireAt: LOCAL_USER_VIP_EXPIRE_AT,
          updatedAt: nowIso(),
        })
        .where(eq(users.id, existing.id))
    }
    await ensureWallet(existing.id)
    return (await getLocalUserByEmail()) ?? existing
  }

  return db.transaction(async (tx) => {
    const now = nowIso()
    const inviteCode = await createUniqueInviteCode(tx)

    await tx.insert(users).values({
      userNo: createUserNo(),
      inviteCode,
      invitedByUserId: null,
      invitedByInviteCodeId: null,
      email: LOCAL_USER_EMAIL,
      phone: null,
      passwordHash: hashPassword(
        process.env.LOCAL_SINGLE_USER_PASSWORD || "local-only-password",
      ),
      name: LOCAL_USER_NAME,
      avatarUrl: null,
      role: "admin",
      status: "active",
      institutionName: null,
      watermarkLogoUrl: null,
      watermarkEnabled: 0,
      watermarkOpacity: 35,
      watermarkVersion: 1,
      watermarkUpdatedAt: null,
      vipTier: "super",
      vipExpireAt: LOCAL_USER_VIP_EXPIRE_AT,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    })

    const [created] = await tx
      .select(userReadColumns)
      .from(users)
      .where(eq(users.email, LOCAL_USER_EMAIL))
      .limit(1)

    if (!created) {
      throw new Error("本地用户初始化失败")
    }

    await ensureWallet(created.id, tx)
    return created
  })
}
