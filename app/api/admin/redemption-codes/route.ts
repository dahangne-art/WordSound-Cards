import { z } from "zod"

import { requireAdmin } from "@/src/server/auth/session"
import { writeAdminAction } from "@/src/server/services/admin-service"
import {
  createRedemptionCodes,
  listAdminRedemptionCodes,
} from "@/src/server/services/redemption-code-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

const createSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(500).default(1),
  rewardType: z.enum(["credits", "vip_days", "mixed"]).default("credits"),
  rewardCredits: z.coerce.number().int().min(0).default(0),
  rewardVipDays: z.coerce.number().int().min(0).default(0),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  perUserLimit: z.coerce.number().int().positive().default(1),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
})

function summarizeRedemptionCode(item: {
  id: number
  code: string
  rewardType: string
  rewardCredits: number
  rewardVipDays: number
  maxUses: number | null
  perUserLimit: number
  startsAt: string | null
  expiresAt: string | null
  status: string
}) {
  return {
    id: item.id,
    code: item.code,
    status: item.status,
    rewardType: item.rewardType,
    rewardCredits: item.rewardCredits,
    rewardVipDays: item.rewardVipDays,
    maxUses: item.maxUses,
    perUserLimit: item.perUserLimit,
    startsAt: item.startsAt,
    expiresAt: item.expiresAt,
  }
}

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminRedemptionCodes({
      code: searchParams.get("code") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      rewardType: searchParams.get("rewardType") ?? undefined,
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

    const codes = await createRedemptionCodes({
      quantity: body.quantity,
      rewardType: body.rewardType,
      rewardCredits: body.rewardCredits,
      rewardVipDays: body.rewardVipDays,
      maxUses: body.maxUses === undefined ? 1 : body.maxUses,
      perUserLimit: body.perUserLimit,
      startsAt: body.startsAt || null,
      expiresAt: body.expiresAt || null,
      adminUserId: admin.id,
    })

    await writeAdminAction({
      adminUserId: admin.id,
      actionType: "redemption_code_create",
      targetType: "redemption_code",
      detailJson: {
        requested: body,
        effective: codes.map(summarizeRedemptionCode),
      },
      ip: request.headers.get("x-forwarded-for"),
    })

    return ok({ codes })
  } catch (error) {
    return errorToResponse(error)
  }
}
