import "server-only"

import { cookies } from "next/headers"
import { and, eq, gt, isNull } from "drizzle-orm"

import { db } from "@/src/server/db"
import { userSessions, users } from "@/src/server/db/schema"
import { env } from "@/src/server/env"
import { getOrCreateLocalSingleUser } from "@/src/server/services/local-single-user-service"
import { createRandomToken, hashToken } from "@/src/server/utils/id"
import { daysFromNow, nowIso, parseStoredDateTime } from "@/src/server/utils/time"

export async function createSession(
  userId: number,
  options?: {
    ip?: string | null
    userAgent?: string | null
    ttlDays?: number
  },
) {
  const rawToken = createRandomToken(48)
  const hashedToken = hashToken(rawToken)
  const now = nowIso()
  const expiresAt = daysFromNow(options?.ttlDays ?? 7)

  await db.insert(userSessions).values({
    sessionToken: hashedToken,
    userId,
    expiredAt: expiresAt,
    lastSeenAt: now,
    revokedAt: null,
    ip: options?.ip ?? null,
    userAgent: options?.userAgent ?? null,
    createdAt: now,
  })

  const cookieStore = await cookies()
  cookieStore.set(env.SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: parseStoredDateTime(expiresAt),
  })
}

export async function clearSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.delete(env.SESSION_COOKIE_NAME)
}

export async function revokeCurrentSession() {
  const session = await getCurrentSession()
  if (!session) {
    await clearSessionCookie()
    return
  }

  await db
    .update(userSessions)
    .set({
      revokedAt: nowIso(),
    })
    .where(eq(userSessions.id, session.id))

  await clearSessionCookie()
}

export async function revokeAllSessionsForUser(userId: number) {
  await db
    .update(userSessions)
    .set({
      revokedAt: nowIso(),
    })
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
}

export async function getCurrentSession() {
  const cookieStore = await cookies()
  const rawToken = cookieStore.get(env.SESSION_COOKIE_NAME)?.value
  if (!rawToken) return null

  const hashedToken = hashToken(rawToken)
  const now = nowIso()

  const [session] = await db
    .select({
      id: userSessions.id,
      userId: userSessions.userId,
      expiredAt: userSessions.expiredAt,
      revokedAt: userSessions.revokedAt,
    })
    .from(userSessions)
    .where(
      and(
        eq(userSessions.sessionToken, hashedToken),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiredAt, now),
      ),
    )
    .limit(1)

  if (!session) return null

  await db
    .update(userSessions)
    .set({
      lastSeenAt: now,
    })
    .where(eq(userSessions.id, session.id))

  return session
}

export async function getCurrentUserRecord() {
  const localUser = await getOrCreateLocalSingleUser()
  if (localUser) return localUser

  const session = await getCurrentSession()
  if (!session) {
    return null
  }

  const [user] = await db
    .select({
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
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1)

  if (!user) return null
  return user
}

export async function requireUser() {
  const user = await getCurrentUserRecord()
  if (!user) {
    throw new Error("UNAUTHORIZED")
  }
  if (user.status !== "active") {
    throw new Error("ACCOUNT_DISABLED")
  }
  return user
}

export async function requireAdmin() {
  const user = await requireUser()
  if (user.role !== "admin") {
    throw new Error("FORBIDDEN")
  }
  return user
}
