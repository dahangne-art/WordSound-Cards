import { z } from "zod"

import { requireUser } from "@/src/server/auth/session"
import {
  createGeneration,
  listGenerationsByUser,
} from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

const createSchema = z.object({
  topic: z.string().trim().min(1),
  style: z.enum(["scene", "cross-section", "cartoon"]),
  requestId: z.string().trim().min(6),
  provider: z.enum(["jimeng", "gemini"]).optional(),
})

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    const body = createSchema.parse(await request.json())
    const record = await createGeneration({
      userId: user.id,
      topic: body.topic,
      style: body.style,
      requestId: body.requestId,
      provider: body.provider,
    })

    return ok({
      generation: {
        id: String(record.id),
        generationNo: record.generationNo,
        topic: record.topic,
        style: record.style,
        provider: record.provider,
        imageUrl: record.imageUrl,
        cost: record.costCredits,
        status: record.status,
        errorMessage: record.errorMessage,
        createdAt: record.createdAt,
      },
    })
  } catch (error) {
    return errorToResponse(error)
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(request.url)
    const page = Number(searchParams.get("page") || "1")
    const pageSize = Number(searchParams.get("pageSize") || "20")
    const rows = await listGenerationsByUser(user.id, page, pageSize)

    return ok({
      generations: rows.map((record) => ({
        id: String(record.id),
        generationNo: record.generationNo,
        topic: record.topic,
        style: record.style,
        provider: record.provider,
        imageUrl: record.imageUrl,
        cost: record.costCredits,
        status: record.status,
        createdAt: record.createdAt,
      })),
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
