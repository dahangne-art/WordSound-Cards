import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { users } from "@/src/server/db/schema"
import { createRandomToken } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import { getSafeUserProfile, getUserById } from "@/src/server/services/user-service"
import { normalizeVipState } from "@/src/server/services/membership-service"

function getNextWatermarkVersion(currentVersion?: number | null) {
  return Math.max(currentVersion ?? 1, 1) + 1
}

export async function updateUserWatermarkSettings(
  userId: number,
  input: {
    institutionName?: string
    enabled?: boolean
  },
) {
  const user = await getUserById(userId)
  if (!user) {
    throw new Error("用户不存在")
  }

  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })
  const now = nowIso()
  const nextInstitutionName =
    input.institutionName !== undefined
      ? input.institutionName.trim() || null
      : user.institutionName
  const nextEnabled =
    input.enabled !== undefined ? input.enabled : Boolean(user.watermarkEnabled)
  const requestsEnableWatermark = input.enabled === true

  if (requestsEnableWatermark && !membership.isVipActive) {
    throw new Error("开通 VIP 后可启用水印")
  }

  if (requestsEnableWatermark && !user.watermarkLogoUrl) {
    throw new Error("请先上传机构 Logo 再开启水印")
  }

  const shouldUpdateName = nextInstitutionName !== user.institutionName
  const shouldUpdateEnabled =
    input.enabled !== undefined && nextEnabled !== Boolean(user.watermarkEnabled)
  const shouldBumpVersion = shouldUpdateEnabled

  if (!shouldUpdateName && !shouldUpdateEnabled) {
    return getSafeUserProfile(userId)
  }

  await db
    .update(users)
    .set({
      ...(shouldUpdateName ? { institutionName: nextInstitutionName } : {}),
      ...(input.enabled !== undefined
        ? { watermarkEnabled: nextEnabled ? 1 : 0 }
        : {}),
      ...(shouldBumpVersion
        ? { watermarkVersion: getNextWatermarkVersion(user.watermarkVersion) }
        : {}),
      watermarkUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, userId))

  return getSafeUserProfile(userId)
}

export async function saveUserWatermarkLogo(userId: number, logoUrl: string) {
  const user = await getUserById(userId)
  if (!user) {
    throw new Error("用户不存在")
  }

  const now = nowIso()
  await db
    .update(users)
    .set({
      watermarkLogoUrl: logoUrl,
      watermarkVersion: getNextWatermarkVersion(user.watermarkVersion),
      watermarkUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, userId))

  return getSafeUserProfile(userId)
}

export async function deleteUserWatermarkLogo(userId: number) {
  const user = await getUserById(userId)
  if (!user) {
    throw new Error("用户不存在")
  }

  if (!user.watermarkLogoUrl && !user.watermarkEnabled) {
    return getSafeUserProfile(userId)
  }

  const now = nowIso()
  await db
    .update(users)
    .set({
      watermarkLogoUrl: null,
      watermarkEnabled: 0,
      watermarkVersion: getNextWatermarkVersion(user.watermarkVersion),
      watermarkUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, userId))

  return getSafeUserProfile(userId)
}

export function createWatermarkLogoFileName(userId: number) {
  return `logo_${userId}_${Date.now()}_${createRandomToken(6)}`
}
