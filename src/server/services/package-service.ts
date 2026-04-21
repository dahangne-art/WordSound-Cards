import "server-only"

import { asc, eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { creditPackages } from "@/src/server/db/schema"
import { DEFAULT_PACKAGE_SEED } from "@/src/server/config/business"
import { fenToYuan } from "@/src/server/utils/money"
import { nowIso } from "@/src/server/utils/time"

async function ensureDefaultPackages() {
  const existing = await db.select({ id: creditPackages.id }).from(creditPackages).limit(1)
  if (existing.length > 0) return

  const now = nowIso()
  await db.insert(creditPackages).values(
    DEFAULT_PACKAGE_SEED.map((item) => ({
      ...item,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })),
  )
}

export async function listPublicPackages() {
  await ensureDefaultPackages()

  const rows = await db
    .select()
    .from(creditPackages)
    .where(eq(creditPackages.status, "active"))
    .orderBy(asc(creditPackages.sortOrder))

  return rows.map((row) => ({
    id: String(row.id),
    name: row.name,
    credits: row.credits,
    amount: fenToYuan(row.priceFen),
    bonus: row.bonusCredits || 0,
    popular: Boolean(row.isPopular),
    description: row.description ?? "",
  }))
}

export async function listAdminPackages() {
  await ensureDefaultPackages()
  return db.select().from(creditPackages).orderBy(asc(creditPackages.sortOrder))
}

export async function getPackageById(packageId: number) {
  await ensureDefaultPackages()
  const [pkg] = await db
    .select()
    .from(creditPackages)
    .where(eq(creditPackages.id, packageId))
    .limit(1)

  return pkg ?? null
}

export async function createPackage(input: {
  packageCode: string
  name: string
  priceFen: number
  credits: number
  bonusCredits?: number
  description?: string | null
  isPopular?: boolean
  status?: string
  sortOrder?: number
}) {
  const now = nowIso()
  await db.insert(creditPackages).values({
    packageCode: input.packageCode,
    name: input.name,
    priceFen: input.priceFen,
    credits: input.credits,
    bonusCredits: input.bonusCredits ?? 0,
    description: input.description ?? null,
    isPopular: input.isPopular ? 1 : 0,
    status: input.status ?? "active",
    sortOrder: input.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
  })
}

export async function updatePackage(
  packageId: number,
  input: Partial<{
    packageCode: string
    name: string
    priceFen: number
    credits: number
    bonusCredits: number
    description: string | null
    isPopular: boolean
    status: string
    sortOrder: number
  }>,
) {
  await db
    .update(creditPackages)
    .set({
      ...(input.packageCode !== undefined ? { packageCode: input.packageCode } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.priceFen !== undefined ? { priceFen: input.priceFen } : {}),
      ...(input.credits !== undefined ? { credits: input.credits } : {}),
      ...(input.bonusCredits !== undefined
        ? { bonusCredits: input.bonusCredits }
        : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isPopular !== undefined
        ? { isPopular: input.isPopular ? 1 : 0 }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(creditPackages.id, packageId))
}
