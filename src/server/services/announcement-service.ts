import "server-only"

import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  like,
  lte,
  or,
  sql,
} from "drizzle-orm"

import { db } from "@/src/server/db"
import { announcementReads, announcements } from "@/src/server/db/schema"
import { createAnnouncementNo } from "@/src/server/utils/id"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso, parseStoredDateTime } from "@/src/server/utils/time"
import type {
  AdminAnnouncement,
  AnnouncementBlock,
  AnnouncementContent,
  AnnouncementInline,
  AnnouncementStatus,
  UnreadAnnouncement,
} from "@/types/announcement"

const ANNOUNCEMENT_STATUSES: AnnouncementStatus[] = [
  "draft",
  "published",
  "archived",
]

const MAX_UNREAD_ANNOUNCEMENTS = 20

type AnnouncementRow = typeof announcements.$inferSelect

type CreateAnnouncementInput = {
  title: string
  summary?: string | null
  contentJson: AnnouncementContent
  status?: AnnouncementStatus
  priority?: number
  requireAck?: boolean
  startsAt?: string | null
  endsAt?: string | null
  adminUserId: number
}

type UpdateAnnouncementInput = Partial<
  Omit<CreateAnnouncementInput, "adminUserId">
> & {
  adminUserId: number
}

function assertStatus(status: string): AnnouncementStatus {
  if (!ANNOUNCEMENT_STATUSES.includes(status as AnnouncementStatus)) {
    throw new Error("公告状态不正确")
  }
  return status as AnnouncementStatus
}

function normalizeOptionalDateTime(value?: string | null) {
  const trimmed = value?.trim()
  if (!trimmed) return null

  const normalized = trimmed.replace("T", " ")
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(normalized)) {
    return `${normalized}:00.000`
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
    return `${normalized}.000`
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{1,6}$/.test(normalized)) {
    return normalized.replace(/\.(\d{1,6})$/, (_, fraction: string) => {
      return `.${fraction.padEnd(3, "0").slice(0, 3)}`
    })
  }

  const parsed = parseStoredDateTime(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("公告时间格式不正确")
  }

  return normalized
}

function assertValidTimeWindow(startsAt: string | null, endsAt: string | null) {
  if (!startsAt || !endsAt) return

  const start = parseStoredDateTime(startsAt).getTime()
  const end = parseStoredDateTime(endsAt).getTime()

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error("公告时间格式不正确")
  }
  if (end < start) {
    throw new Error("公告结束时间不能早于开始时间")
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeText(value: unknown, maxLength: number) {
  const text = typeof value === "string" ? value.trim() : ""
  if (!text) return ""
  return text.length > maxLength ? text.slice(0, maxLength) : text
}

function isSafeHref(href: string) {
  return (
    href.startsWith("/") ||
    href.startsWith("https://") ||
    href.startsWith("http://")
  )
}

function normalizeInline(value: unknown): AnnouncementInline | null {
  if (!isPlainRecord(value)) return null

  if (value.type === "link") {
    const text = normalizeText(value.text, 300)
    const href = normalizeText(value.href, 1000)
    if (!text || !href || !isSafeHref(href)) return null
    return {
      type: "link",
      text,
      href,
      ...(value.bold === true ? { bold: true } : {}),
    }
  }

  if (value.type === "text") {
    const text = normalizeText(value.text, 1000)
    if (!text) return null
    return {
      type: "text",
      text,
      ...(value.bold === true ? { bold: true } : {}),
    }
  }

  return null
}

function normalizeInlineArray(value: unknown): AnnouncementInline[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => normalizeInline(item))
    .filter((item): item is AnnouncementInline => Boolean(item))
}

function normalizeBlock(value: unknown): AnnouncementBlock | null {
  if (!isPlainRecord(value)) return null

  if (value.type === "divider") {
    return { type: "divider" }
  }

  if (value.type === "heading") {
    const children = normalizeInlineArray(value.children)
    if (children.length === 0) return null
    return {
      type: "heading",
      level: value.level === 3 ? 3 : 2,
      children,
    }
  }

  if (value.type === "paragraph") {
    const children = normalizeInlineArray(value.children)
    if (children.length === 0) return null
    return {
      type: "paragraph",
      children,
    }
  }

  if (value.type === "list") {
    if (!Array.isArray(value.items)) return null
    const items = value.items
      .map((item) => normalizeInlineArray(item))
      .filter((item) => item.length > 0)
    if (items.length === 0) return null
    return {
      type: "list",
      items,
    }
  }

  return null
}

export function normalizeAnnouncementContent(input: unknown): AnnouncementContent {
  if (!isPlainRecord(input) || input.version !== 1 || !Array.isArray(input.blocks)) {
    throw new Error("公告内容格式不正确")
  }

  const blocks = input.blocks
    .map((block) => normalizeBlock(block))
    .filter((block): block is AnnouncementBlock => Boolean(block))

  const hasText = blocks.some((block) => {
    if (block.type === "divider") return false
    if (block.type === "list") return block.items.some((item) => item.length > 0)
    return block.children.length > 0
  })

  if (!hasText) {
    throw new Error("公告内容不能为空")
  }

  return {
    version: 1,
    blocks,
  }
}

function serializeAdminAnnouncement(
  row: AnnouncementRow,
  readCount = 0,
): AdminAnnouncement {
  return {
    id: row.id,
    announcementNo: row.announcementNo,
    title: row.title,
    summary: row.summary,
    contentJson: row.contentJson,
    status: assertStatus(row.status),
    priority: row.priority,
    requireAck: Boolean(row.requireAck),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    publishedAt: row.publishedAt,
    readCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function serializeUnreadAnnouncement(row: AnnouncementRow): UnreadAnnouncement {
  return {
    id: row.id,
    announcementNo: row.announcementNo,
    title: row.title,
    summary: row.summary,
    contentJson: row.contentJson,
    requireAck: Boolean(row.requireAck),
    publishedAt: row.publishedAt,
  }
}

async function getAnnouncementRow(id: number) {
  const [row] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, id))
    .limit(1)

  return row ?? null
}

function getPublishedAtForUpdate(
  existing: AnnouncementRow,
  nextStatus: AnnouncementStatus | undefined,
  now: string,
) {
  if (nextStatus !== "published") return existing.publishedAt
  return existing.publishedAt ?? now
}

function getReadableWindowConditions(now: string) {
  return and(
    eq(announcements.status, "published"),
    or(isNull(announcements.startsAt), lte(announcements.startsAt, now)),
    or(isNull(announcements.endsAt), gt(announcements.endsAt, now)),
  )
}

export async function createAnnouncement(input: CreateAnnouncementInput) {
  const title = input.title.trim()
  if (!title) {
    throw new Error("公告标题不能为空")
  }
  if (title.length > 160) {
    throw new Error("公告标题不能超过 160 个字符")
  }

  const startsAt = normalizeOptionalDateTime(input.startsAt)
  const endsAt = normalizeOptionalDateTime(input.endsAt)
  assertValidTimeWindow(startsAt, endsAt)

  const status = assertStatus(input.status ?? "draft")
  const now = nowIso()
  const announcementNo = createAnnouncementNo()

  await db.insert(announcements).values({
    announcementNo,
    title,
    summary: input.summary?.trim() || null,
    contentJson: normalizeAnnouncementContent(input.contentJson),
    status,
    priority: input.priority ?? 0,
    requireAck: input.requireAck === false ? 0 : 1,
    startsAt,
    endsAt,
    publishedAt: status === "published" ? now : null,
    createdByAdminUserId: input.adminUserId,
    updatedByAdminUserId: null,
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.announcementNo, announcementNo))
    .limit(1)

  if (!created) {
    throw new Error("公告创建失败")
  }

  return serializeAdminAnnouncement(created)
}

export async function listAdminAnnouncements(filters?: {
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}) {
  const { page, pageSize, offset } = normalizePagination({
    page: filters?.page,
    pageSize: filters?.pageSize,
  })
  const conditions = []

  if (filters?.status?.trim()) {
    conditions.push(eq(announcements.status, assertStatus(filters.status.trim())))
  }
  if (filters?.keyword?.trim()) {
    conditions.push(like(announcements.title, `%${filters.keyword.trim()}%`))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(announcements)
      .where(where)
      .orderBy(desc(announcements.createdAt))
      .limit(pageSize)
      .offset(offset),
    db.select({ total: count() }).from(announcements).where(where),
  ])

  const pagination = buildPaginationMeta({
    page,
    pageSize,
    total: Number(totalRow?.total ?? 0),
  })

  if (rows.length === 0) {
    return {
      items: [],
      pagination,
    }
  }

  const readCounts = await db
    .select({
      announcementId: announcementReads.announcementId,
      value: count(),
    })
    .from(announcementReads)
    .where(inArray(announcementReads.announcementId, rows.map((row) => row.id)))
    .groupBy(announcementReads.announcementId)

  const readCountById = new Map(
    readCounts.map((item) => [item.announcementId, Number(item.value)]),
  )

  return {
    items: rows.map((row) =>
      serializeAdminAnnouncement(row, readCountById.get(row.id) ?? 0),
    ),
    pagination,
  }
}

export async function getAdminAnnouncement(id: number) {
  const row = await getAnnouncementRow(id)
  if (!row) {
    throw new Error("公告不存在")
  }

  const [readCount] = await db
    .select({ value: count() })
    .from(announcementReads)
    .where(eq(announcementReads.announcementId, id))

  return serializeAdminAnnouncement(row, Number(readCount?.value ?? 0))
}

export async function updateAnnouncement(id: number, input: UpdateAnnouncementInput) {
  const existing = await getAnnouncementRow(id)
  if (!existing) {
    throw new Error("公告不存在")
  }

  const nextTitle = input.title === undefined ? undefined : input.title.trim()
  if (nextTitle !== undefined && !nextTitle) {
    throw new Error("公告标题不能为空")
  }
  if (nextTitle !== undefined && nextTitle.length > 160) {
    throw new Error("公告标题不能超过 160 个字符")
  }

  const startsAt =
    input.startsAt === undefined
      ? existing.startsAt
      : normalizeOptionalDateTime(input.startsAt)
  const endsAt =
    input.endsAt === undefined ? existing.endsAt : normalizeOptionalDateTime(input.endsAt)
  assertValidTimeWindow(startsAt, endsAt)

  const nextStatus =
    input.status === undefined ? undefined : assertStatus(input.status)
  const now = nowIso()

  await db
    .update(announcements)
    .set({
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      ...(input.summary !== undefined
        ? { summary: input.summary?.trim() || null }
        : {}),
      ...(input.contentJson !== undefined
        ? { contentJson: normalizeAnnouncementContent(input.contentJson) }
        : {}),
      ...(nextStatus !== undefined ? { status: nextStatus } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.requireAck !== undefined
        ? { requireAck: input.requireAck ? 1 : 0 }
        : {}),
      ...(input.startsAt !== undefined ? { startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt } : {}),
      ...(nextStatus !== undefined
        ? { publishedAt: getPublishedAtForUpdate(existing, nextStatus, now) }
        : {}),
      updatedByAdminUserId: input.adminUserId,
      updatedAt: now,
    })
    .where(eq(announcements.id, id))

  return getAdminAnnouncement(id)
}

export async function archiveAnnouncement(id: number, adminUserId: number) {
  const existing = await getAnnouncementRow(id)
  if (!existing) {
    throw new Error("公告不存在")
  }

  await db
    .update(announcements)
    .set({
      status: "archived",
      updatedByAdminUserId: adminUserId,
      updatedAt: nowIso(),
    })
    .where(eq(announcements.id, id))
}

export async function listUnreadAnnouncementsForUser(userId: number) {
  const now = nowIso()

  const rows = await db
    .select({
      id: announcements.id,
      announcementNo: announcements.announcementNo,
      title: announcements.title,
      summary: announcements.summary,
      contentJson: announcements.contentJson,
      status: announcements.status,
      priority: announcements.priority,
      requireAck: announcements.requireAck,
      startsAt: announcements.startsAt,
      endsAt: announcements.endsAt,
      publishedAt: announcements.publishedAt,
      createdByAdminUserId: announcements.createdByAdminUserId,
      updatedByAdminUserId: announcements.updatedByAdminUserId,
      createdAt: announcements.createdAt,
      updatedAt: announcements.updatedAt,
    })
    .from(announcements)
    .leftJoin(
      announcementReads,
      and(
        eq(announcementReads.announcementId, announcements.id),
        eq(announcementReads.userId, userId),
      ),
    )
    .where(and(getReadableWindowConditions(now), isNull(announcementReads.id)))
    .orderBy(
      desc(announcements.priority),
      desc(announcements.publishedAt),
      desc(announcements.createdAt),
    )
    .limit(MAX_UNREAD_ANNOUNCEMENTS)

  return rows.map((row) => serializeUnreadAnnouncement(row))
}

export async function markAnnouncementRead(input: {
  announcementId: number
  userId: number
  ip?: string | null
  userAgent?: string | null
}) {
  const now = nowIso()

  const [announcement] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(and(eq(announcements.id, input.announcementId), getReadableWindowConditions(now)))
    .limit(1)

  if (!announcement) {
    throw new Error("公告不存在或已失效")
  }

  await db
    .insert(announcementReads)
    .values({
      announcementId: input.announcementId,
      userId: input.userId,
      readAt: now,
      ip: input.ip ?? null,
      userAgent: input.userAgent?.slice(0, 500) ?? null,
    })
    .onDuplicateKeyUpdate({
      set: {
        readAt: sql`${announcementReads.readAt}`,
      },
    })
}
