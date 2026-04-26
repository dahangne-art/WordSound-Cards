import { requireAdmin } from "@/src/server/auth/session"
import { listAdminGenerations } from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const generations = await listAdminGenerations({
      userId: searchParams.get("userId")
        ? Number(searchParams.get("userId"))
        : undefined,
      email: searchParams.get("email") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      generationNo: searchParams.get("generationNo") ?? undefined,
      groupNo: searchParams.get("groupNo") ?? undefined,
      page: Number(searchParams.get("page") || "1"),
      pageSize: Number(searchParams.get("pageSize") || "20"),
    })

    return ok({
      generations: generations.map((record) => ({
        id: String(record.id),
        generationNo: record.generationNo,
        userId: String(record.userId),
        email: record.email,
        batchIndex: record.batchIndex,
        variantGroupNo: record.variantGroupNo,
        variantIndex: record.variantIndex,
        variantCount: record.variantCount,
        variantTotalCostCredits: record.variantTotalCostCredits,
        topic: record.topic,
        style: record.style,
        provider: record.provider,
        upstream: record.upstream,
        model: record.model,
        attempts: record.attempts,
        imageUrl: record.imageUrl,
        cost: record.costCredits,
        status: record.status,
        errorMessage: record.errorMessage,
        createdAt: record.createdAt,
      })),
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
