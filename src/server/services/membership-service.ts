import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { membershipGrants, users } from "@/src/server/db/schema"
import { createMembershipGrantNo } from "@/src/server/utils/id"
import { daysFrom, isFutureTime, nowIso } from "@/src/server/utils/time"

type Executor = any

export type MembershipTier = "free" | "vip" | "super"

function membershipTierRank(tier: MembershipTier) {
  if (tier === "super") return 2
  if (tier === "vip") return 1
  return 0
}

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
  return grantMembershipBenefit(executor, {
    userId: input.userId,
    tier: input.tier,
    durationDays: input.durationDays,
    sourceType: "order",
    sourceId: input.orderId,
    orderId: input.orderId,
    membershipPlanId: input.membershipPlanId,
    remark: `订单 ${input.orderId} 开通 ${input.planName}`,
  })
}

export async function grantMembershipBenefit(
  executor: Executor,
  input: {
    userId: number
    tier: "vip" | "super"
    durationDays: number
    sourceType: "order" | "redemption_code" | "admin"
    sourceId?: number | null
    orderId?: number | null
    membershipPlanId?: number | null
    remark: string
  },
) {
  const [user] = await executor
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
    .for("update")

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
  const nextTier =
    membershipTierRank(current.vipTier) > membershipTierRank(input.tier)
      ? current.vipTier
      : input.tier

  await executor
    .update(users)
    .set({
      vipTier: nextTier,
      vipExpireAt: nextExpireAt,
      updatedAt: nowIso(),
    })
    .where(eq(users.id, input.userId))

  const grantNo = createMembershipGrantNo()
  await executor.insert(membershipGrants).values({
    grantNo,
    userId: input.userId,
    orderId: input.orderId ?? null,
    membershipPlanId: input.membershipPlanId ?? null,
    sourceType: input.sourceType,
    sourceId: input.sourceId ?? null,
    durationDays: input.durationDays,
    tierBefore: current.vipTier,
    tierAfter: nextTier,
    expireAtBefore: current.vipExpireAt,
    expireAtAfter: nextExpireAt,
    remark: input.remark,
    createdAt: nowIso(),
  })

  const [grant] = await executor
    .select({
      id: membershipGrants.id,
      grantNo: membershipGrants.grantNo,
    })
    .from(membershipGrants)
    .where(eq(membershipGrants.grantNo, grantNo))
    .limit(1)

  if (!grant) {
    throw new Error("会员发放记录创建失败")
  }

  return {
    grantId: grant.id,
    grantNo: grant.grantNo,
    tierBefore: current.vipTier,
    tierAfter: nextTier,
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
