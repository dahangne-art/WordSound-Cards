import { requireUser } from "@/src/server/auth/session"
import {
  buildBatchExportDownloadFileName,
  getGenerationBatchExportAsset,
} from "@/src/server/services/generation-batch-export-service"
import { resolveImageAsset } from "@/src/server/integrations/storage/image-asset"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail } from "@/src/server/utils/http"

export async function GET(
  _request: Request,
  context: { params: Promise<{ batchNo: string; exportNo: string }> },
) {
  try {
    const user = await requireUser()
    const { batchNo, exportNo } = await context.params
    const result = await getGenerationBatchExportAsset({
      batchNo,
      exportNo,
      userId: user.id,
    })

    if (!result) {
      return fail("导出文件不存在", 404)
    }

    const asset = await resolveImageAsset(result.exportRow.fileUrl!)
    return new Response(asset.buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          buildBatchExportDownloadFileName({
            batchNo: result.batch.batchNo,
            exportNo: result.exportRow.exportNo,
            mode: result.exportRow.exportMode,
            createdAt: result.exportRow.createdAt,
          }),
        )}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "导出文件尚未准备完成"
    ) {
      return fail(error.message, 409)
    }

    return errorToResponse(error)
  }
}
