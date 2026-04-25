import "server-only"

import { asc, eq, inArray, notInArray } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { membershipPlans } from "@/src/server/db/schema"
import {
  DEFAULT_MEMBERSHIP_PLAN_SEED,
  VIP_MONTHLY_GIFT_CREDITS,
} from "@/src/server/config/business"
import { fenToYuan } from "@/src/server/utils/money"
import { nowIso } from "@/src/server/utils/time"

async function ensureDefaultMembershipPlans() {
  await ensureDatabaseSchema()

  const now = nowIso()
  const activePlanCodes = DEFAULT_MEMBERSHIP_PLAN_SEED.map((item) => item.planCode)

  for (const item of DEFAULT_MEMBERSHIP_PLAN_SEED) {
    const [existing] = await db
      .select({ id: membershipPlans.id })
      .from(membershipPlans)
      .where(eq(membershipPlans.planCode, item.planCode))
      .limit(1)

    if (existing) {
      await db
        .update(membershipPlans)
        .set({
          ...item,
          status: "active",
          updatedAt: now,
        })
        .where(eq(membershipPlans.id, existing.id))
      continue
    }

    await db.insert(membershipPlans).values({
      ...item,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
  }

  if (activePlanCodes.length > 0) {
    await db
      .update(membershipPlans)
      .set({
        status: "inactive",
        updatedAt: now,
      })
      .where(notInArray(membershipPlans.planCode, activePlanCodes))
  }
}

export async function listPublicMembershipPlans() {
  await ensureDefaultMembershipPlans()

  const rows = await db
    .select()
    .from(membershipPlans)
    .where(
      inArray(
        membershipPlans.planCode,
        DEFAULT_MEMBERSHIP_PLAN_SEED.map((item) => item.planCode),
      ),
    )
    .orderBy(asc(membershipPlans.sortOrder))

  return rows.map((row) => ({
    id: String(row.id),
    planCode: row.planCode,
    name: row.name,
    tier: row.tier === "super" ? "super" : "vip",
    amount: fenToYuan(row.priceFen),
    giftCredits: row.tier === "vip" ? VIP_MONTHLY_GIFT_CREDITS : 0,
    durationDays: row.durationDays,
    description: row.description ?? "",
    popular: Boolean(row.isPopular),
  }))
}

export async function getMembershipPlanById(planId: number) {
  await ensureDefaultMembershipPlans()

  const [plan] = await db
    .select()
    .from(membershipPlans)
    .where(eq(membershipPlans.id, planId))
    .limit(1)

  return plan ?? null
}
