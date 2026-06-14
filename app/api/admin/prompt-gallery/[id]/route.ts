import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  archivePromptGalleryItem,
  getAdminPromptGalleryItem,
  updatePromptGalleryItem,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const statusSchema = z.enum(["draft", "published", "archived"])

const mutationSchema = z.object({
  slug: z.string().trim().max(160).optional(),
  source: z.string().trim().max(80).optional(),
  sourceExternalId: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().nullable().optional(),
  prompt: z.string().trim().min(1).optional(),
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

function parseId(value: string) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("提示词 ID 不正确")
  }
  return id
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin()
    const { id } = await context.params
    const item = await getAdminPromptGalleryItem(parseId(id))
    if (!item) {
      return fail("提示词不存在", 404)
    }

    return ok(
      { item },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const itemId = parseId(id)
    const body = mutationSchema.parse(await request.json())
    const item = await updatePromptGalleryItem(itemId, body)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType:
        body.status === "published"
          ? "prompt_gallery_publish"
          : body.status === "archived"
            ? "prompt_gallery_archive"
            : "prompt_gallery_update",
      targetType: "prompt_gallery_item",
      targetId: itemId,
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return PUT(request, context)
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const itemId = parseId(id)
    await archivePromptGalleryItem(itemId)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "prompt_gallery_archive",
      targetType: "prompt_gallery_item",
      targetId: itemId,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
