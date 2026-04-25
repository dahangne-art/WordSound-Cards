import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { membershipGrants, users } from "@/src/server/db/schema"
import { createMembershipGrantNo } from "@/src/server/utils/id"
import { daysFrom, isFutureTime, nowIso } from "@/src/server/utils/time"

type Executor = any

export type MembershipTier = "free" | "vip" | "super"

export function normalizeVipState(input: {
  vipTier?: string | null
  vipExpireAt?: string | null
}) {
  const active = isFutureTime(input.vipExpireAt)
  const rawTier = (input.vipTier || "free").toLowerCase()
  const tier = rawTier === "super" ? "super" : rawTier === "vip" ? "vip" : "free"

  if (!active) {
    return {
      vipTier: "free" as MembershipTier,
      vipExpireAt: null,
      isVipActive: false,
    }
  }

  return {
    vipTier: tier === "free" ? ("vip" as MembershipTier) : (tier as MembershipTier),
    vipExpireAt: input.vipExpireAt ?? null,
    isVipActive: tier !== "free",
  }
}

export async function applyMembershipGrant(
  executor: Executor,
  input: {
    userId: number
    orderId: number
    membershipPlanId: number
    tier: "vip" | "super"
    durationDays: number
    planName: string
  },
) {
  const [user] = await executor
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)

  if (!user) {
    throw new Error("用户不存在")
  }

  const current = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })
  const baseExpireAt = current.vipExpireAt && isFutureTime(current.vipExpireAt)
    ? current.vipExpireAt
    : nowIso()
  const nextExpireAt = daysFrom(baseExpireAt, input.durationDays)

  await executor
    .update(users)
    .set({
      vipTier: input.tier,
      vipExpireAt: nextExpireAt,
      updatedAt: nowIso(),
    })
    .where(eq(users.id, input.userId))

  await executor.insert(membershipGrants).values({
    grantNo: createMembershipGrantNo(),
    userId: input.userId,
    orderId: input.orderId,
    membershipPlanId: input.membershipPlanId,
    tierBefore: current.vipTier,
    tierAfter: input.tier,
    expireAtBefore: current.vipExpireAt,
    expireAtAfter: nextExpireAt,
    remark: `订单 ${input.orderId} 开通 ${input.planName}`,
    createdAt: nowIso(),
  })

  return {
    tierBefore: current.vipTier,
    tierAfter: input.tier,
    expireAtBefore: current.vipExpireAt,
    expireAtAfter: nextExpireAt,
  }
}

export async function listMembershipGrantsByOrderId(orderId: number) {
  return db
    .select()
    .from(membershipGrants)
    .where(eq(membershipGrants.orderId, orderId))
}
