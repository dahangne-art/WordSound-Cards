import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  archiveAnnouncement,
  getAdminAnnouncement,
  updateAnnouncement,
} from "@/src/server/services/announcement-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import type { AnnouncementContent } from "@/types/announcement"

const statusSchema = z.enum(["draft", "published", "archived"])

const updateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  summary: z.string().trim().max(255).nullable().optional(),
  contentJson: z.unknown().optional(),
  status: statusSchema.optional(),
  priority: z.coerce.number().int().min(-1000).max(1000).optional(),
  requireAck: z.boolean().optional(),
  startsAt: z.string().trim().nullable().optional(),
  endsAt: z.string().trim().nullable().optional(),
})

function parseId(value: string) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("公告 ID 不正确")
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
    const announcement = await getAdminAnnouncement(parseId(id))
    return ok(
      { announcement },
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
    const announcementId = parseId(id)
    const body = updateSchema.parse(await request.json())
    const announcement = await updateAnnouncement(announcementId, {
      ...body,
      summary: body.summary === undefined ? undefined : body.summary,
      startsAt: body.startsAt === undefined ? undefined : body.startsAt,
      endsAt: body.endsAt === undefined ? undefined : body.endsAt,
      contentJson:
        body.contentJson === undefined
          ? undefined
          : (body.contentJson as AnnouncementContent),
      adminUserId: admin.id,
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType:
        body.status === "published"
          ? "announcement_publish"
          : body.status === "archived"
            ? "announcement_archive"
            : "announcement_update",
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

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const announcementId = parseId(id)
    await archiveAnnouncement(announcementId, admin.id)

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "announcement_archive",
      targetType: "announcement",
      targetId: announcementId,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
