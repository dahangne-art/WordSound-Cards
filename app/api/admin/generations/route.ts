import { requireAdmin } from "@/src/server/auth/session"
import { listAdminGenerations } from "@/src/server/services/generation-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"
import { parsePaginationParams } from "@/src/server/utils/pagination"

export async function GET(request: Request) {
  try {
    await requireAdmin()
    const { searchParams } = new URL(request.url)
    const { page, pageSize } = parsePaginationParams(searchParams)
    const result = await listAdminGenerations({
      userId: searchParams.get("userId")
        ? Number(searchParams.get("userId"))
        : undefined,
      email: searchParams.get("email") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      generationType:
        searchParams.get("generationType") ?? searchParams.get("type") ?? undefined,
      generationNo: searchParams.get("generationNo") ?? undefined,
      groupNo: searchParams.get("groupNo") ?? undefined,
      page,
      pageSize,
    })

    return ok({
      generations: result.items.map((record) => ({
        id: String(record.id),
        generationNo: record.generationNo,
        userId: String(record.userId),
        email: record.email,
        batchIndex: record.batchIndex,
        variantGroupNo: record.variantGroupNo,
        variantIndex: record.variantIndex,
        variantCount: record.variantCount,
        variantTotalCostCredits: record.variantTotalCostCredits,
        generationType: record.generationType,
        promptSnapshot: record.promptSnapshot,
        topic: record.topic,
        style: record.style,
        provider: record.provider,
        upstream: record.upstream,
        model: record.model,
        attempts: record.attempts,
        imageUrl: record.imageUrl,
        interactiveMap: record.interactiveMap,
        cost: record.costCredits,
        status: record.status,
        errorMessage: record.errorMessage,
        createdAt: record.createdAt,
      })),
      pagination: result.pagination,
    })
  } catch (error) {
    return errorToResponse(error)
  }
}
