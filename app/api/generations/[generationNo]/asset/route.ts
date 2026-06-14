import { requireUser } from "@/src/server/auth/session"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import {
  buildGenerationDownloadFileName,
  getGenerationByNo,
} from "@/src/server/services/generation-service"
import { ensureUserInviteCode } from "@/src/server/services/invitation-service"
import {
  assertQrDownloadAllowed,
  consumeQrDownloadUsage,
  isQrDownloadLimitExceededError,
  QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
  QR_DOWNLOAD_LIMIT_MESSAGE,
} from "@/src/server/services/user-feature-usage-service"
import {
  resolveGenerationDownloadAsset,
  resolveGenerationAssetUrl,
  resolveGenerationQrDownloadAsset,
} from "@/src/server/services/watermark-render-service"
import { getPublicAppOrigin } from "@/src/server/utils/app-origin"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail } from "@/src/server/utils/http"
import { normalizeGenerationType } from "@/types/generator"

export async function GET(
  request: Request,
  context: { params: Promise<{ generationNo: string }> },
) {
  let generationNo = ""
  let userId: number | null = null
  let mode = "preview"

  try {
    const user = await requireUser()
    userId = user.id
    ;({ generationNo } = await context.params)
    mode = new URL(request.url).searchParams.get("mode") || "preview"
    const record = await getGenerationByNo(generationNo, user.id)

    if (!record) {
      return fail("生成记录不存在", 404)
    }
    if (record.status !== "success" || !record.imageUrl) {
      return fail("图片尚未生成完成", 409)
    }

    if (mode === "download") {
      const { asset, fileName } = await resolveGenerationDownloadAsset(record, user)
      const downloadFileName =
        record.downloadFileName ||
        fileName ||
        buildGenerationDownloadFileName({
          topic: record.topic,
          generationType: record.generationType,
          provider: record.provider,
          createdAt: record.createdAt,
          batchIndex: record.batchIndex,
        })
      return new Response(asset.buffer, {
        status: 200,
        headers: {
          "Content-Type": asset.mediaType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(downloadFileName)}`,
          "Cache-Control": "private, no-store",
        },
      })
    }

    if (mode === "download-qr") {
      if (normalizeGenerationType(record.generationType) === "image") {
        return fail("通用图片不支持音频卡二维码下载", 400)
      }
      await assertQrDownloadAllowed(user)
      const origin = getPublicAppOrigin(request)
      const inviteCode = await ensureUserInviteCode(record.userId)
      const audioCardUrl = new URL(
        `/audio-card/${encodeURIComponent(generationNo)}`,
        origin,
      )
      audioCardUrl.searchParams.set("invite", inviteCode)
      const { asset, fileName } = await resolveGenerationQrDownloadAsset(
        record,
        user,
        audioCardUrl.toString(),
      )
      await consumeQrDownloadUsage(user)

      return new Response(asset.buffer, {
        status: 200,
        headers: {
          "Content-Type": asset.mediaType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "Cache-Control": "private, no-store",
        },
      })
    }

    const assetUrl = await resolveGenerationAssetUrl(record, user)
    const asset = await resolveImageAsset(assetUrl)
    return new Response(asset.buffer, {
      status: 200,
      headers: {
        "Content-Type": asset.mediaType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300, stale-while-revalidate=86400",
      },
    })
  } catch (error) {
    console.error("[generation-asset] error:", {
      generationNo,
      userId,
      mode,
      error,
    })
    if (isQrDownloadLimitExceededError(error)) {
      return fail(QR_DOWNLOAD_LIMIT_MESSAGE, 403, {
        code: QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
        reason: QR_DOWNLOAD_LIMIT_EXCEEDED_CODE,
        entitlement: error.entitlement,
      })
    }
    return errorToResponse(error)
  }
}
