import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createPromptGalleryCategory,
  listPromptGalleryCategories,
} from "@/src/server/services/prompt-gallery-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const categorySchema = z.object({
  slug: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(120),
  groupKey: z.enum(["use_case", "style", "subject", "tag"]),
  parentId: z.union([z.string().trim(), z.number(), z.null()]).optional(),
  sortOrder: z.coerce.number().int().optional(),
  status: z.enum(["active", "inactive"]).optional(),
})

export async function GET() {
  try {
    await requireAdmin()
    const categories = await listPromptGalleryCategories({ includeInactive: true })
    return ok(
      { categories },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = categorySchema.parse(await request.json())
    const category = await createPromptGalleryCategory(body)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "prompt_gallery_category_create",
      targetType: "prompt_gallery_category",
      targetId: Number(category.id),
      detailJson: {
        title: category.title,
        slug: category.slug,
        groupKey: category.groupKey,
      },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ category })
  } catch (error) {
    return errorToResponse(error)
  }
}
