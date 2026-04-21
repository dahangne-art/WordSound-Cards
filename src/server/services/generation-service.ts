import "server-only"

import { and, desc, eq, like } from "drizzle-orm"

import { DEFAULT_PROVIDER } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { generationRecords, users } from "@/src/server/db/schema"
import { expandSceneTopic } from "@/src/server/integrations/ai/expand-scene"
import { generateVocabularyCardImage } from "@/src/server/integrations/ai/generate-vocab-card"
import { persistGeneratedImage } from "@/src/server/integrations/storage/local-storage"
import { createGenerationNo } from "@/src/server/utils/id"
import { nowIso } from "@/src/server/utils/time"
import { applyWalletChange, getWalletByUserId } from "@/src/server/services/wallet-service"
import { getGenerationCost } from "@/lib/packages"
import type { CardStyle, ImageProvider } from "@/types/generator"

export async function createGeneration(input: {
  userId: number
  topic: string
  style: CardStyle
  requestId: string
  provider?: ImageProvider
}) {
  const provider = input.provider ?? DEFAULT_PROVIDER
  const costCredits = getGenerationCost(provider)
  const topic = input.topic.trim()

  if (!topic) {
    throw new Error("请输入场景或主题")
  }

  const [existing] = await db
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.userId, input.userId),
        eq(generationRecords.requestId, input.requestId),
      ),
    )
    .limit(1)

  if (existing) {
    return existing
  }

  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < costCredits) {
    throw new Error(`余额不足，生成一张需要 ${costCredits} credits`)
  }

  const now = nowIso()
  const generationNo = createGenerationNo()

  const created = await db.transaction(async (tx) => {
    await applyWalletChange(tx, {
      userId: input.userId,
      changeType: "generation_consume",
      direction: "out",
      credits: costCredits,
      remark: `生成单词卡片：${topic}`,
    })

    await tx.insert(generationRecords).values({
      generationNo,
      requestId: input.requestId,
      userId: input.userId,
      topic,
      style: input.style,
      provider,
      costCredits,
      status: "processing",
      imageUrl: null,
      inputPayload: {
        topic,
        style: input.style,
        provider,
      },
      expandResult: null,
      generateResult: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    })

    const [inserted] = await tx
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.generationNo, generationNo))
      .limit(1)

    if (!inserted) {
      throw new Error("生成记录创建失败")
    }

    return inserted
  })

  try {
    const expanded = await expandSceneTopic(topic)
    const generated = await generateVocabularyCardImage({
      scene: expanded,
      style: input.style,
      provider,
    })
    const imageUrl = await persistGeneratedImage(generated.imageUrl, generationNo)

    await db
      .update(generationRecords)
      .set({
        status: "success",
        imageUrl,
        expandResult: expanded as unknown as Record<string, unknown>,
        generateResult: generated as unknown as Record<string, unknown>,
        updatedAt: nowIso(),
      })
      .where(eq(generationRecords.id, created.id))

    const [finalRecord] = await db
      .select()
      .from(generationRecords)
      .where(eq(generationRecords.id, created.id))
      .limit(1)

    if (!finalRecord) {
      throw new Error("生成记录读取失败")
    }

    return finalRecord
  } catch (error) {
    await db.transaction(async (tx) => {
      await tx
        .update(generationRecords)
        .set({
          status: "failed",
          errorMessage: error instanceof Error ? error.message : "生成失败",
          updatedAt: nowIso(),
        })
        .where(eq(generationRecords.id, created.id))

      await applyWalletChange(tx, {
        userId: input.userId,
        changeType: "generation_refund",
        direction: "in",
        credits: costCredits,
        relatedGenerationId: created.id,
        remark: `生成失败退回：${topic}`,
      })
    })

    throw error
  }
}

export async function listGenerationsByUser(userId: number, page = 1, pageSize = 20) {
  const offset = (page - 1) * pageSize
  return db
    .select()
    .from(generationRecords)
    .where(eq(generationRecords.userId, userId))
    .orderBy(desc(generationRecords.createdAt))
    .limit(pageSize)
    .offset(offset)
}

export async function getGenerationByNo(generationNo: string, userId?: number) {
  const conditions = [eq(generationRecords.generationNo, generationNo)]
  if (typeof userId === "number") {
    conditions.push(eq(generationRecords.userId, userId))
  }

  const [record] = await db
    .select()
    .from(generationRecords)
    .where(and(...conditions))
    .limit(1)

  return record ?? null
}

export async function listAdminGenerations(filters?: {
  userId?: number
  email?: string
  status?: string
  page?: number
  pageSize?: number
}) {
  const page = filters?.page ?? 1
  const pageSize = filters?.pageSize ?? 20
  const offset = (page - 1) * pageSize
  const conditions = []
  if (filters?.userId) {
    conditions.push(eq(generationRecords.userId, filters.userId))
  }
  if (filters?.email?.trim()) {
    conditions.push(like(users.email, `%${filters.email.trim().toLowerCase()}%`))
  }
  if (filters?.status) {
    conditions.push(eq(generationRecords.status, filters.status))
  }

  return db
    .select({
      id: generationRecords.id,
      generationNo: generationRecords.generationNo,
      userId: generationRecords.userId,
      email: users.email,
      topic: generationRecords.topic,
      style: generationRecords.style,
      provider: generationRecords.provider,
      costCredits: generationRecords.costCredits,
      status: generationRecords.status,
      imageUrl: generationRecords.imageUrl,
      errorMessage: generationRecords.errorMessage,
      createdAt: generationRecords.createdAt,
    })
    .from(generationRecords)
    .innerJoin(users, eq(users.id, generationRecords.userId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(generationRecords.createdAt))
    .limit(pageSize)
    .offset(offset)
}
