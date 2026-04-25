"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Archive, Download, Loader2, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"
import type { GenerationBatchExportPayload } from "@/types/generator"

export default function BatchExportStatusPage() {
  const params = useParams<{ batchNo: string; exportNo: string }>()
  const [exportRecord, setExportRecord] =
    useState<GenerationBatchExportPayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let timer: number | null = null

    async function load() {
      try {
        const data = await apiFetch<{ export: GenerationBatchExportPayload }>(
          `/api/generation-batches/${params.batchNo}/exports/${params.exportNo}`,
        )
        if (cancelled) return
        setExportRecord(data.export)
        setError(null)
        if (data.export.status === "processing") {
          timer = window.setTimeout(load, 1500)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "导出状态读取失败")
        }
      }
    }

    void load()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [params.batchNo, params.exportNo])

  const status = exportRecord?.status

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          批量导出状态
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {params.batchNo} · {params.exportNo}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-start gap-3">
          {status === "processing" || !exportRecord ? (
            <Loader2 className="mt-1 h-5 w-5 animate-spin text-muted-foreground" />
          ) : status === "success" ? (
            <Archive className="mt-1 h-5 w-5 text-foreground/70" />
          ) : (
            <XCircle className="mt-1 h-5 w-5 text-destructive" />
          )}
          <div className="min-w-0 flex-1">
            <div className="font-medium">
              {status === "success"
                ? "导出已完成"
                : status === "failed"
                  ? "导出失败"
                  : status === "expired"
                    ? "导出已过期"
                    : "正在打包 ZIP"}
            </div>
            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
              <div>图片数量：{exportRecord?.itemCount ?? "-"}</div>
              <div>
                文件大小：
                {exportRecord?.fileSize
                  ? `${Math.ceil(exportRecord.fileSize / 1024)} KB`
                  : "-"}
              </div>
              <div>
                机构水印：
                {exportRecord
                  ? exportRecord.watermarkEnabled
                    ? "已添加"
                    : "未添加"
                  : "-"}
              </div>
              <div>
                创建时间：
                {exportRecord?.createdAt ? formatDateTime(exportRecord.createdAt) : "-"}
              </div>
              {exportRecord?.errorMessage ? (
                <div className="text-destructive">{exportRecord.errorMessage}</div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {status === "success" ? (
            <Button asChild>
              <a
                href={`/api/generation-batches/${params.batchNo}/exports/${params.exportNo}/asset`}
              >
                <Download className="h-4 w-4" />
                下载 ZIP
              </a>
            </Button>
          ) : null}
          <Button variant="outline" asChild>
            <Link href="/dashboard/history">返回历史</Link>
          </Button>
        </div>
      </div>

      {error ? <div className="text-sm text-destructive">{error}</div> : null}
    </div>
  )
}
