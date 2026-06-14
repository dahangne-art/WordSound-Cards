import "server-only"

import { createHash, randomUUID } from "node:crypto"

import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  like,
  or,
  type SQL,
} from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import {
  promptGalleryCategories,
  promptGalleryImages,
  promptGalleryItemCategories,
  promptGalleryItems,
} from "@/src/server/db/schema"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso } from "@/src/server/utils/time"
import {
  persistImageBuffer,
} from "@/src/server/integrations/storage"
import {
  resolveImageAsset,
} from "@/src/server/integrations/storage/image-asset"
import type {
  AdminPromptGalleryItemPayload,
  PromptGalleryCategoryMutationInput,
  PromptGalleryCategoryPayload,
  PromptGalleryItemPayload,
  PromptGalleryListFilters,
  PromptGalleryMutationInput,
  PromptGalleryStatus,
} from "@/types/prompt-gallery"

type GalleryItemRow = typeof promptGalleryItems.$inferSelect
type GalleryImageRow = typeof promptGalleryImages.$inferSelect
type GalleryCategoryRow = typeof promptGalleryCategories.$inferSelect
type GalleryItemCategoryRow = typeof promptGalleryItemCategories.$inferSelect

const DEFAULT_PAGE_SIZE = 24
const MAX_PAGE_SIZE = 60
const DEFAULT_ADMIN_PAGE_SIZE = 20
const MAX_ADMIN_PAGE_SIZE = 100
const VALID_STATUSES: PromptGalleryStatus[] = [
  "draft",
  "published",
  "archived",
]
const VALID_CATEGORY_GROUPS = ["use_case", "style", "subject", "tag"]
const VALID_CATEGORY_STATUSES = ["active", "inactive"]

function normalizeSearchText(value?: string | null) {
  const text = value?.trim()
  return text || undefined
}

function normalizeStatus(value?: string | null): PromptGalleryStatus | undefined {
  if (!value || value === "all") return undefined
  if (VALID_STATUSES.includes(value as PromptGalleryStatus)) {
    return value as PromptGalleryStatus
  }
  throw new Error("图库状态不正确")
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140)
}

function normalizeCategoryGroup(value?: string | null) {
  const groupKey = value?.trim() || "tag"
  if (!VALID_CATEGORY_GROUPS.includes(groupKey)) {
    throw new Error("分类分组不正确")
  }
  return groupKey
}

function normalizeCategoryStatus(value?: string | null) {
  const status = value?.trim() || "active"
  if (!VALID_CATEGORY_STATUSES.includes(status)) {
    throw new Error("分类状态不正确")
  }
  return status
}

function uniqueFileName(prefix = "gallery") {
  return `${prefix}-${Date.now()}-${randomUUID().replace(/-/g, "").slice(0, 12)}`
}

function buildStableSlug(input: {
  slug?: string
  source?: string
  sourceExternalId?: string | null
  title: string
}) {
  const explicit = input.slug ? normalizeSlug(input.slug) : ""
  if (explicit) return explicit

  const source = normalizeSlug(input.source || "prompt")
  const externalId = normalizeSlug(input.sourceExternalId || "")
  const title = normalizeSlug(input.title)
  const suffix = externalId || title || String(Date.now())
  return `${source}-${suffix}`.slice(0, 160)
}

function truncateByChars(value: string, length: number) {
  const chars = Array.from(value.replace(/\s+/g, " ").trim())
  if (chars.length <= length) return chars.join("")
  return `${chars.slice(0, length).join("")}...`
}

function appendImageTransform(url: string, transform: string) {
  if (!url.startsWith("https://file.yboshi.com/")) return url
  return `${url}${url.includes("?") ? "|" : "?"}${transform}`
}

function buildGalleryThumbnailUrl(url: string) {
  return appendImageTransform(url, "imageView2/2/w/600/format/webp/q/75")
}

function toImagePayload(row: GalleryImageRow) {
  const displayUrl = row.localImageUrl || row.imageUrl

  return {
    id: String(row.id),
    imageUrl: row.imageUrl,
    localImageUrl: row.localImageUrl,
    displayUrl,
    thumbnailUrl: buildGalleryThumbnailUrl(displayUrl),
    width: row.width,
    height: row.height,
    alt: row.alt,
    sortOrder: row.sortOrder,
  }
}

function toCategoryPayload(row: GalleryCategoryRow): PromptGalleryCategoryPayload {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    groupKey: row.groupKey,
    parentId: row.parentId ? String(row.parentId) : null,
    sortOrder: row.sortOrder,
    status: row.status,
  }
}

function toItemPayload(
  row: GalleryItemRow,
  images: GalleryImageRow[],
  categories: GalleryCategoryRow[],
  options?: {
    includePrompt?: boolean
    admin?: boolean
  },
): PromptGalleryItemPayload | AdminPromptGalleryItemPayload {
  const base = {
    id: String(row.id),
    slug: row.slug,
    source: row.source,
    sourceExternalId: row.sourceExternalId,
    model: row.model,
    title: row.title,
    description: row.description,
    promptPreview: truncateByChars(row.prompt, 140),
    ...(options?.includePrompt ? { prompt: row.prompt } : {}),
    translatedPrompt: row.translatedPrompt,
    language: row.language,
    authorName: row.authorName,
    authorLink: row.authorLink,
    sourceLink: row.sourceLink,
    license: row.license,
    needReferenceImages: Boolean(row.needReferenceImages),
    featured: Boolean(row.featured),
    status: row.status,
    sortOrder: row.sortOrder,
    metadataJson: row.metadataJson,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    images: images.map(toImagePayload),
    categories: categories.map(toCategoryPayload),
  }

  if (!options?.admin) {
    return base
  }

  return {
    ...base,
    prompt: row.prompt,
    imageUrls: images.map((image) => image.localImageUrl || image.imageUrl),
    categoryIds: categories.map((category) => String(category.id)),
  }
}

async function getImagesForItemIds(itemIds: number[]) {
  if (!itemIds.length) return new Map<number, GalleryImageRow[]>()

  const rows = await db
    .select()
    .from(promptGalleryImages)
    .where(inArray(promptGalleryImages.itemId, itemIds))
    .orderBy(asc(promptGalleryImages.itemId), asc(promptGalleryImages.sortOrder))

  const byItem = new Map<number, GalleryImageRow[]>()
  for (const row of rows) {
    const current = byItem.get(row.itemId)
    if (current) current.push(row)
    else byItem.set(row.itemId, [row])
  }
  return byItem
}

async function getCategoriesForItemIds(itemIds: number[]) {
  if (!itemIds.length) return new Map<number, GalleryCategoryRow[]>()

  const links = await db
    .select()
    .from(promptGalleryItemCategories)
    .where(inArray(promptGalleryItemCategories.itemId, itemIds))

  const categoryIds = Array.from(new Set(links.map((link) => link.categoryId)))
  if (!categoryIds.length) return new Map<number, GalleryCategoryRow[]>()

  const categories = await db
    .select()
    .from(promptGalleryCategories)
    .where(inArray(promptGalleryCategories.id, categoryIds))
    .orderBy(asc(promptGalleryCategories.groupKey), asc(promptGalleryCategories.sortOrder))

  const categoryById = new Map(categories.map((category) => [category.id, category]))
  const byItem = new Map<number, GalleryCategoryRow[]>()
  for (const link of links) {
    const category = categoryById.get(link.categoryId)
    if (!category) continue
    const current = byItem.get(link.itemId)
    if (current) current.push(category)
    else byItem.set(link.itemId, [category])
  }
  return byItem
}

async function getItemIdsByCategorySlug(slug?: string) {
  const categorySlug = normalizeSearchText(slug)
  if (!categorySlug) return undefined

  const [category] = await db
    .select()
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.slug, categorySlug))
    .limit(1)

  if (!category) return []

  const links = await db
    .select()
    .from(promptGalleryItemCategories)
    .where(eq(promptGalleryItemCategories.categoryId, category.id))

  return links.map((link) => link.itemId)
}

function buildListConditions(input: PromptGalleryListFilters & { admin?: boolean }) {
  const conditions: SQL[] = []
  const status = normalizeStatus(input.status)
  const keyword = normalizeSearchText(input.q)
  const model = normalizeSearchText(input.model)
  const source = normalizeSearchText(input.source)

  if (input.admin) {
    if (status) conditions.push(eq(promptGalleryItems.status, status))
  } else {
    conditions.push(eq(promptGalleryItems.status, "published"))
  }

  if (keyword) {
    const pattern = `%${keyword}%`
    conditions.push(
      or(
        like(promptGalleryItems.title, pattern),
        like(promptGalleryItems.description, pattern),
        like(promptGalleryItems.prompt, pattern),
      )!,
    )
  }

  if (model) conditions.push(eq(promptGalleryItems.model, model))
  if (source) conditions.push(eq(promptGalleryItems.source, source))
  if (typeof input.featured === "boolean") {
    conditions.push(eq(promptGalleryItems.featured, input.featured ? 1 : 0))
  }

  return conditions
}

async function listItemsBase(
  input: PromptGalleryListFilters & { admin?: boolean },
) {
  await ensureDatabaseSchema()

  const { page, pageSize, offset } = normalizePagination({
    page: input.page,
    pageSize: input.pageSize,
    defaultPageSize: input.admin ? DEFAULT_ADMIN_PAGE_SIZE : DEFAULT_PAGE_SIZE,
    maxPageSize: input.admin ? MAX_ADMIN_PAGE_SIZE : MAX_PAGE_SIZE,
  })
  const conditions = buildListConditions(input)
  const categoryItemIds = await getItemIdsByCategorySlug(input.category)
  if (categoryItemIds) {
    if (categoryItemIds.length === 0) {
      return {
        items: [],
        pagination: buildPaginationMeta({ page, pageSize, total: 0 }),
      }
    }
    conditions.push(inArray(promptGalleryItems.id, categoryItemIds))
  }

  const where = conditions.length ? and(...conditions) : undefined
  const [totalRow] = await db
    .select({ value: count() })
    .from(promptGalleryItems)
    .where(where)

  const rows = await db
    .select()
    .from(promptGalleryItems)
    .where(where)
    .orderBy(
      desc(promptGalleryItems.featured),
      asc(promptGalleryItems.sortOrder),
      desc(promptGalleryItems.createdAt),
    )
    .limit(pageSize)
    .offset(offset)

  const itemIds = rows.map((row) => row.id)
  const [imagesByItem, categoriesByItem] = await Promise.all([
    getImagesForItemIds(itemIds),
    getCategoriesForItemIds(itemIds),
  ])

  return {
    items: rows.map((row) =>
      toItemPayload(
        row,
        imagesByItem.get(row.id) ?? [],
        categoriesByItem.get(row.id) ?? [],
        {
          includePrompt: Boolean(input.admin || input.includePrompt),
          admin: Boolean(input.admin),
        },
      ),
    ),
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.value ?? 0),
    }),
  }
}

export async function listPromptGalleryItems(input: PromptGalleryListFilters = {}) {
  return listItemsBase(input)
}

export async function listAdminPromptGalleryItems(
  input: PromptGalleryListFilters = {},
) {
  return listItemsBase({
    ...input,
    admin: true,
  })
}

async function getItemPayloadById(
  itemId: number,
  options?: {
    publicOnly?: boolean
    admin?: boolean
  },
) {
  const conditions: SQL[] = [eq(promptGalleryItems.id, itemId)]
  if (options?.publicOnly) {
    conditions.push(eq(promptGalleryItems.status, "published"))
  }

  const [row] = await db
    .select()
    .from(promptGalleryItems)
    .where(and(...conditions))
    .limit(1)

  if (!row) return null

  const [imagesByItem, categoriesByItem] = await Promise.all([
    getImagesForItemIds([row.id]),
    getCategoriesForItemIds([row.id]),
  ])

  return toItemPayload(
    row,
    imagesByItem.get(row.id) ?? [],
    categoriesByItem.get(row.id) ?? [],
    {
      includePrompt: true,
      admin: options?.admin,
    },
  )
}

export async function getPromptGalleryItemBySlug(slug: string) {
  await ensureDatabaseSchema()

  const normalizedSlug = normalizeSearchText(slug)
  if (!normalizedSlug) return null

  const [row] = await db
    .select({ id: promptGalleryItems.id })
    .from(promptGalleryItems)
    .where(
      and(
        eq(promptGalleryItems.slug, normalizedSlug),
        eq(promptGalleryItems.status, "published"),
      ),
    )
    .limit(1)

  return row ? getItemPayloadById(row.id, { publicOnly: true }) : null
}

export async function getAdminPromptGalleryItem(id: number) {
  await ensureDatabaseSchema()
  return getItemPayloadById(id, { admin: true })
}

export async function listPromptGalleryCategories(options?: {
  includeInactive?: boolean
}) {
  await ensureDatabaseSchema()

  const rows = await db
    .select()
    .from(promptGalleryCategories)
    .where(
      options?.includeInactive
        ? undefined
        : eq(promptGalleryCategories.status, "active"),
    )
    .orderBy(
      asc(promptGalleryCategories.groupKey),
      asc(promptGalleryCategories.sortOrder),
      asc(promptGalleryCategories.title),
    )

  return rows.map(toCategoryPayload)
}

export async function createPromptGalleryCategory(
  input: PromptGalleryCategoryMutationInput,
) {
  await ensureDatabaseSchema()

  const title = input.title.trim()
  if (!title) {
    throw new Error("分类名称不能为空")
  }

  const slug = normalizeSlug(input.slug || title)
  if (!slug) {
    throw new Error("分类 slug 不能为空")
  }

  const parentId =
    input.parentId === null || input.parentId === undefined || input.parentId === ""
      ? null
      : Number(input.parentId)
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    throw new Error("父级分类 ID 不正确")
  }

  const now = nowIso()
  await db.insert(promptGalleryCategories).values({
    slug,
    title,
    groupKey: normalizeCategoryGroup(input.groupKey),
    parentId,
    sortOrder: Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : 0,
    status: normalizeCategoryStatus(input.status),
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await db
    .select()
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.slug, slug))
    .limit(1)
  if (!created) {
    throw new Error("分类创建失败")
  }
  return toCategoryPayload(created)
}

export async function updatePromptGalleryCategory(
  id: number,
  input: Partial<PromptGalleryCategoryMutationInput>,
) {
  await ensureDatabaseSchema()

  const [existing] = await db
    .select()
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.id, id))
    .limit(1)
  if (!existing) {
    throw new Error("分类不存在")
  }

  const title = input.title === undefined ? existing.title : input.title.trim()
  if (!title) {
    throw new Error("分类名称不能为空")
  }

  const slug =
    input.slug === undefined ? existing.slug : normalizeSlug(input.slug || title)
  if (!slug) {
    throw new Error("分类 slug 不能为空")
  }

  const parentId =
    input.parentId === undefined
      ? existing.parentId
      : input.parentId === null || input.parentId === ""
        ? null
        : Number(input.parentId)
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    throw new Error("父级分类 ID 不正确")
  }

  await db
    .update(promptGalleryCategories)
    .set({
      slug,
      title,
      groupKey: normalizeCategoryGroup(input.groupKey ?? existing.groupKey),
      parentId,
      sortOrder:
        input.sortOrder === undefined
          ? existing.sortOrder
          : Number.isFinite(input.sortOrder)
            ? Number(input.sortOrder)
            : 0,
      status: normalizeCategoryStatus(input.status ?? existing.status),
      updatedAt: nowIso(),
    })
    .where(eq(promptGalleryCategories.id, id))

  const [updated] = await db
    .select()
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.id, id))
    .limit(1)
  if (!updated) {
    throw new Error("分类读取失败")
  }
  return toCategoryPayload(updated)
}

export async function archivePromptGalleryCategory(id: number) {
  await ensureDatabaseSchema()

  await db
    .update(promptGalleryCategories)
    .set({
      status: "inactive",
      updatedAt: nowIso(),
    })
    .where(eq(promptGalleryCategories.id, id))
}

export async function uploadPromptGalleryImage(input: {
  file: File
  itemId?: number | null
}) {
  await ensureDatabaseSchema()

  const mediaType = input.file.type || "application/octet-stream"
  if (!mediaType.startsWith("image/")) {
    throw new Error("只能上传图片文件")
  }

  const maxBytes = 12 * 1024 * 1024
  if (input.file.size > maxBytes) {
    throw new Error("图片不能超过 12MB")
  }

  const buffer = Buffer.from(await input.file.arrayBuffer())
  const url = await persistImageBuffer({
    buffer,
    mediaType,
    directorySegments: ["uploads", "prompt-gallery"],
    fileName: uniqueFileName("prompt-gallery"),
  })

  return { url }
}

export async function transferPromptGalleryImage(input: {
  imageUrl: string
}) {
  await ensureDatabaseSchema()

  const sourceUrl = input.imageUrl.trim()
  if (!sourceUrl) {
    throw new Error("图片 URL 不能为空")
  }

  const asset = await resolveImageAsset(sourceUrl)
  const hash = createHash("sha1").update(sourceUrl).digest("hex").slice(0, 12)
  const url = await persistImageBuffer({
    ...asset,
    directorySegments: ["uploads", "prompt-gallery"],
    fileName: `prompt-gallery-${hash}-${Date.now()}`,
  })

  return { url }
}

async function replacePromptGalleryImages(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  itemId: number,
  imageUrls: string[] | undefined,
) {
  if (!imageUrls) return

  await tx
    .delete(promptGalleryImages)
    .where(eq(promptGalleryImages.itemId, itemId))

  const normalized = imageUrls
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, 12)

  if (!normalized.length) return

  const now = nowIso()
  await tx.insert(promptGalleryImages).values(
    normalized.map((url, index) => ({
      itemId,
      imageUrl: url,
      localImageUrl: null,
      width: null,
      height: null,
      alt: null,
      sortOrder: index,
      createdAt: now,
    })),
  )
}

async function replacePromptGalleryCategoryBindings(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  itemId: number,
  categoryIds: string[] | undefined,
) {
  if (!categoryIds) return

  await tx
    .delete(promptGalleryItemCategories)
    .where(eq(promptGalleryItemCategories.itemId, itemId))

  const ids = Array.from(
    new Set(
      categoryIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  )
  if (!ids.length) return

  await tx.insert(promptGalleryItemCategories).values(
    ids.map((categoryId) => ({
      itemId,
      categoryId,
    })),
  )
}

function assertMutationInput(input: PromptGalleryMutationInput) {
  if (!input.title.trim()) {
    throw new Error("标题不能为空")
  }
  if (!input.prompt.trim()) {
    throw new Error("提示词不能为空")
  }
}

function normalizeMutationInput(input: PromptGalleryMutationInput) {
  assertMutationInput(input)
  const status = normalizeStatus(input.status ?? "draft") ?? "draft"
  const publishedAt = status === "published" ? nowIso() : null

  return {
    slug: buildStableSlug({
      slug: input.slug,
      source: input.source,
      sourceExternalId: input.sourceExternalId,
      title: input.title,
    }),
    source: input.source?.trim() || "manual",
    sourceExternalId: input.sourceExternalId?.trim() || null,
    model: input.model?.trim() || "gpt-image-2",
    title: input.title.trim(),
    description: input.description?.trim() || null,
    prompt: input.prompt.trim(),
    translatedPrompt: input.translatedPrompt?.trim() || null,
    language: input.language?.trim() || "zh",
    authorName: input.authorName?.trim() || null,
    authorLink: input.authorLink?.trim() || null,
    sourceLink: input.sourceLink?.trim() || null,
    license: input.license?.trim() || null,
    needReferenceImages: input.needReferenceImages ? 1 : 0,
    featured: input.featured ? 1 : 0,
    status,
    sortOrder: Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : 0,
    metadataJson: input.metadataJson ?? null,
    publishedAt,
  }
}

export async function createPromptGalleryItem(input: PromptGalleryMutationInput) {
  await ensureDatabaseSchema()

  const values = normalizeMutationInput(input)
  const now = nowIso()

  const itemId = await db.transaction(async (tx) => {
    await tx.insert(promptGalleryItems).values({
      ...values,
      createdAt: now,
      updatedAt: now,
    })

    const [created] = await tx
      .select({ id: promptGalleryItems.id })
      .from(promptGalleryItems)
      .where(eq(promptGalleryItems.slug, values.slug))
      .limit(1)

    if (!created) {
      throw new Error("提示词图库创建失败")
    }

    await replacePromptGalleryImages(tx, created.id, input.imageUrls)
    await replacePromptGalleryCategoryBindings(tx, created.id, input.categoryIds)
    return created.id
  })

  const item = await getAdminPromptGalleryItem(itemId)
  if (!item) {
    throw new Error("提示词图库读取失败")
  }
  return item
}

export async function updatePromptGalleryItem(
  id: number,
  input: Partial<PromptGalleryMutationInput>,
) {
  await ensureDatabaseSchema()

  const [existing] = await db
    .select()
    .from(promptGalleryItems)
    .where(eq(promptGalleryItems.id, id))
    .limit(1)
  if (!existing) {
    throw new Error("提示词不存在")
  }

  const merged: PromptGalleryMutationInput = {
    title: input.title ?? existing.title,
    prompt: input.prompt ?? existing.prompt,
    slug: input.slug ?? existing.slug,
    source: input.source ?? existing.source,
    sourceExternalId:
      input.sourceExternalId === undefined
        ? existing.sourceExternalId
        : input.sourceExternalId,
    model: input.model ?? existing.model,
    description:
      input.description === undefined ? existing.description : input.description,
    translatedPrompt:
      input.translatedPrompt === undefined
        ? existing.translatedPrompt
        : input.translatedPrompt,
    language: input.language ?? existing.language,
    authorName:
      input.authorName === undefined ? existing.authorName : input.authorName,
    authorLink:
      input.authorLink === undefined ? existing.authorLink : input.authorLink,
    sourceLink:
      input.sourceLink === undefined ? existing.sourceLink : input.sourceLink,
    license: input.license === undefined ? existing.license : input.license,
    needReferenceImages:
      input.needReferenceImages ?? Boolean(existing.needReferenceImages),
    featured: input.featured ?? Boolean(existing.featured),
    status: input.status ?? (existing.status as PromptGalleryStatus),
    sortOrder: input.sortOrder ?? existing.sortOrder,
    metadataJson:
      input.metadataJson === undefined ? existing.metadataJson : input.metadataJson,
    imageUrls: input.imageUrls,
    categoryIds: input.categoryIds,
  }
  const values = normalizeMutationInput(merged)

  await db.transaction(async (tx) => {
    await tx
      .update(promptGalleryItems)
      .set({
        ...values,
        publishedAt:
          values.status === "published"
            ? existing.publishedAt ?? values.publishedAt
            : values.publishedAt,
        updatedAt: nowIso(),
      })
      .where(eq(promptGalleryItems.id, id))

    await replacePromptGalleryImages(tx, id, input.imageUrls)
    await replacePromptGalleryCategoryBindings(tx, id, input.categoryIds)
  })

  const item = await getAdminPromptGalleryItem(id)
  if (!item) {
    throw new Error("提示词图库读取失败")
  }
  return item
}

export async function archivePromptGalleryItem(id: number) {
  await ensureDatabaseSchema()

  await db
    .update(promptGalleryItems)
    .set({
      status: "archived",
      updatedAt: nowIso(),
    })
    .where(eq(promptGalleryItems.id, id))
}

export async function upsertPromptGalleryItem(input: PromptGalleryMutationInput) {
  await ensureDatabaseSchema()

  const values = normalizeMutationInput(input)
  const now = nowIso()

  const itemId = await db.transaction(async (tx) => {
    const sourceExternalId = values.sourceExternalId
    const [existing] = sourceExternalId
      ? await tx
          .select({ id: promptGalleryItems.id })
          .from(promptGalleryItems)
          .where(
            and(
              eq(promptGalleryItems.source, values.source),
              eq(promptGalleryItems.sourceExternalId, sourceExternalId),
            ),
          )
          .limit(1)
      : await tx
          .select({ id: promptGalleryItems.id })
          .from(promptGalleryItems)
          .where(eq(promptGalleryItems.slug, values.slug))
          .limit(1)

    if (existing) {
      await tx
        .update(promptGalleryItems)
        .set({
          ...values,
          updatedAt: now,
        })
        .where(eq(promptGalleryItems.id, existing.id))
      await replacePromptGalleryImages(tx, existing.id, input.imageUrls)
      await replacePromptGalleryCategoryBindings(tx, existing.id, input.categoryIds)
      return { id: existing.id, created: false }
    }

    await tx.insert(promptGalleryItems).values({
      ...values,
      createdAt: now,
      updatedAt: now,
    })

    const [created] = await tx
      .select({ id: promptGalleryItems.id })
      .from(promptGalleryItems)
      .where(eq(promptGalleryItems.slug, values.slug))
      .limit(1)
    if (!created) {
      throw new Error("提示词图库写入失败")
    }

    await replacePromptGalleryImages(tx, created.id, input.imageUrls)
    await replacePromptGalleryCategoryBindings(tx, created.id, input.categoryIds)
    return { id: created.id, created: true }
  })

  return itemId
}

export async function upsertPromptGalleryCategory(input: {
  slug: string
  title: string
  groupKey: string
  parentId?: number | null
  sortOrder?: number
  status?: string
}) {
  await ensureDatabaseSchema()

  const slug = normalizeSlug(input.slug)
  if (!slug) {
    throw new Error("分类 slug 不能为空")
  }

  const now = nowIso()
  const [existing] = await db
    .select({ id: promptGalleryCategories.id })
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.slug, slug))
    .limit(1)

  if (existing) {
    await db
      .update(promptGalleryCategories)
      .set({
        title: input.title.trim(),
        groupKey: input.groupKey,
        parentId: input.parentId ?? null,
        sortOrder: input.sortOrder ?? 0,
        status: input.status ?? "active",
        updatedAt: now,
      })
      .where(eq(promptGalleryCategories.id, existing.id))
    return existing.id
  }

  await db.insert(promptGalleryCategories).values({
    slug,
    title: input.title.trim(),
    groupKey: input.groupKey,
    parentId: input.parentId ?? null,
    sortOrder: input.sortOrder ?? 0,
    status: input.status ?? "active",
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await db
    .select({ id: promptGalleryCategories.id })
    .from(promptGalleryCategories)
    .where(eq(promptGalleryCategories.slug, slug))
    .limit(1)

  if (!created) {
    throw new Error("分类写入失败")
  }
  return created.id
}
