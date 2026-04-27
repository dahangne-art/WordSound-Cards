import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createAdminInvitationCode,
  listAdminInvitationCodes,
} from "@/src/server/services/invitation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

const createSchema = z.object({
  code: z.string().trim().max(32).optional(),
  name: z.string().trim().max(100).optional(),
  inviteeRewardCredits: z.coerce.number().int().min(0).default(0),
  inviterRewardCredits: z.coerce.number().int().min(0).default(0),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
})

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminInvitationCodes({
      code: searchParams.get("code") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      ownerEmail: searchParams.get("ownerEmail") ?? undefined,
      page,
      pageSize,
    })

    return ok({ codes: result.items, pagination: result.pagination })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    const body = createSchema.parse(await request.json())

    await createAdminInvitationCode({
      ...body,
      code: body.code || null,
      name: body.name || null,
      startsAt: body.startsAt || null,
      expiresAt: body.expiresAt || null,
      adminUserId: admin.id,
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "invitation_code_create",
      targetType: "invitation_code",
      detailJson: body,
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({})
  } catch (error) {
    return errorToResponse(error)
  }
}
