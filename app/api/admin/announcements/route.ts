import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createAnnouncement,
  listAdminAnnouncements,
} from "@/src/server/services/announcement-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"
import type { AnnouncementContent } from "@/types/announcement"

const statusSchema = z.enum(["draft", "published", "archived"])

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().max(255).nullable().optional(),
  contentJson: z.unknown(),
  status: statusSchema.default("draft"),
  priority: z.coerce.number().int().min(-1000).max(1000).default(0),
  requireAck: z.boolean().default(true),
  startsAt: z.string().trim().nullable().optional(),
  endsAt: z.string().trim().nullable().optional(),
})

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminAnnouncements({
      status: searchParams.get("status") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
      page,
      pageSize,
    })

    return ok(
      { announcements: result.items, pagination: result.pagination },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = createSchema.parse(await request.json())
    const announcement = await createAnnouncement({
      ...body,
      summary: body.summary || null,
      startsAt: body.startsAt || null,
      endsAt: body.endsAt || null,
      contentJson: body.contentJson as AnnouncementContent,
      adminUserId: admin.id,
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "announcement_create",
      targetType: "announcement",
      targetId: announcement.id,
      detailJson: {
        title: announcement.title,
        status: announcement.status,
        priority: announcement.priority,
        requireAck: announcement.requireAck,
        startsAt: announcement.startsAt,
        endsAt: announcement.endsAt,
      },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ announcement })
  } catch (error) {
    return errorToResponse(error)
  }
}
