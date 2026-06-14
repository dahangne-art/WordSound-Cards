import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createPromptGalleryItem,
  listAdminPromptGalleryItems,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"
import type { PromptGalleryStatus } from "@/types/prompt-gallery"

const statusSchema = z.enum(["draft", "published", "archived"])

const mutationSchema = z.object({
  slug: z.string().trim().max(160).optional(),
  source: z.string().trim().max(80).optional(),
  sourceExternalId: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().nullable().optional(),
  prompt: z.string().trim().min(1),
  translatedPrompt: z.string().trim().nullable().optional(),
  language: z.string().trim().max(20).optional(),
  authorName: z.string().trim().max(120).nullable().optional(),
  authorLink: z.string().trim().max(500).nullable().optional(),
  sourceLink: z.string().trim().max(500).nullable().optional(),
  license: z.string().trim().max(80).nullable().optional(),
  needReferenceImages: z.boolean().optional(),
  featured: z.boolean().optional(),
  status: statusSchema.optional(),
  sortOrder: z.coerce.number().int().optional(),
  metadataJson: z.record(z.unknown()).nullable().optional(),
  imageUrls: z.array(z.string().trim()).optional(),
  categoryIds: z.array(z.string().trim()).optional(),
})

function parseBoolean(value: string | null) {
  if (value === "1" || value === "true") return true
  if (value === "0" || value === "false") return false
  return undefined
}

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams, {
      defaultPageSize: 20,
      maxPageSize: 100,
    })
    const result = await listAdminPromptGalleryItems({
      page,
      pageSize,
      q: searchParams.get("q") ?? searchParams.get("keyword") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      model: searchParams.get("model") ?? undefined,
      source: searchParams.get("source") ?? undefined,
      status: (searchParams.get("status") ?? "all") as PromptGalleryStatus | "all",
      featured: parseBoolean(searchParams.get("featured")),
    })

    return ok(
      { items: result.items, pagination: result.pagination },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = mutationSchema.parse(await request.json())
    const item = await createPromptGalleryItem(body)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "prompt_gallery_create",
      targetType: "prompt_gallery_item",
      targetId: Number(item.id),
      detailJson: {
        title: item.title,
        status: item.status,
        source: item.source,
        model: item.model,
      },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ item })
  } catch (error) {
    return errorToResponse(error)
  }
}
