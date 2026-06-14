import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  archivePromptGalleryCategory,
  updatePromptGalleryCategory,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const categorySchema = z.object({
  slug: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  groupKey: z.enum(["use_case", "style", "subject", "tag"]).optional(),
  parentId: z.union([z.string().trim(), z.number(), z.null()]).optional(),
  sortOrder: z.coerce.number().int().optional(),
  status: z.enum(["active", "inactive"]).optional(),
})

function parseId(value: string) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("分类 ID 不正确")
  }
  return id
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const categoryId = parseId(id)
    const body = categorySchema.parse(await request.json())
    const category = await updatePromptGalleryCategory(categoryId, body)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "prompt_gallery_category_update",
      targetType: "prompt_gallery_category",
      targetId: categoryId,
      detailJson: {
        title: category.title,
        slug: category.slug,
        groupKey: category.groupKey,
        status: category.status,
      },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ category })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return PATCH(request, context)
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const categoryId = parseId(id)
    await archivePromptGalleryCategory(categoryId)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "prompt_gallery_category_archive",
      targetType: "prompt_gallery_category",
      targetId: categoryId,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
