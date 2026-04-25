"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Clock3, Download, ImageIcon, Loader2, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BatchResultPanel } from "@/components/generation/batch-result-panel"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ApiError, apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { formatDateTime, formatGenerationCharge } from "@/lib/format"
import { queueFailedBatchItemsOptimistically } from "@/lib/generation-batch-state"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { getImageProviderLabel } from "@/lib/packages"
import type {
  GenerationBatchExportPayload,
  GenerationBatchPayload,
} from "@/types/generator"

type HistoryView = "images" | "batches"

function isTerminalBatchStatus(status: string) {
  return (
    status === "success" ||
    status === "failed" ||
    status === "partial_success" ||
    status === "cancelled"
  )
}

function getBatchStatusLabel(status: string) {
  if (status === "success") return "已完成"
  if (status === "partial_success") return "部分完成"
  if (status === "failed") return "失败"
  if (status === "processing") return "生成中"
  if (status === "queued") return "排队中"
  return status
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export default function HistoryPage() {
  const { generations, user, refresh, refreshGenerations } = useAuth()
  const [view, setView] = useState<HistoryView>("images")
  const [batches, setBatches] = useState<GenerationBatchPayload[]>([])
  const [batchesLoading, setBatchesLoading] = useState(false)
  const [batchesError, setBatchesError] = useState<string | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<GenerationBatchPayload | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [downloadingBatch, setDownloadingBatch] = useState(false)
  const [retryingBatch, setRetryingBatch] = useState(false)
  const [exportingBatch, setExportingBatch] = useState(false)
  const retryingBatchRef = useRef(false)

  function updateBatchInState(nextBatch: GenerationBatchPayload) {
    setSelectedBatch(nextBatch)
    setBatches((items) =>
      items.map((item) =>
        item.batchNo === nextBatch.batchNo ? nextBatch : item,
      ),
    )
  }

  async function loadBatches() {
    setBatchesLoading(true)
    setBatchesError(null)
    try {
      const data = await apiFetch<{ batches: GenerationBatchPayload[] }>(
        "/api/generation-batches?pageSize=50",
      )
      setBatches(data.batches)
    } catch (error) {
      setBatchesError(error instanceof Error ? error.message : "批次加载失败")
    } finally {
      setBatchesLoading(false)
    }
  }

  async function openBatchDetail(batchNo: string) {
    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        `/api/generation-batches/${batchNo}`,
      )
      setSelectedBatch(data.batch)
      setDetailOpen(true)
    } catch (error) {
      setBatchesError(error instanceof Error ? error.message : "批次详情加载失败")
    }
  }

  async function refreshSelectedBatch() {
    if (!selectedBatch) return null
    const data = await apiFetch<{ batch: GenerationBatchPayload }>(
      `/api/generation-batches/${selectedBatch.batchNo}`,
    )
    updateBatchInState(data.batch)
    return data.batch
  }

  async function downloadSelectedBatchItems() {
    if (!selectedBatch || !user) return
    const items = selectedBatch.items
      .filter((item) => item.status === "success" && item.generationNo)
      .sort((a, b) => a.batchIndex - b.batchIndex)

    setDownloadingBatch(true)
    try {
      for (const item of items) {
        const link = document.createElement("a")
        link.href = getGenerationAssetUrl(
          item.generationNo,
          "download",
          {
            watermarkVersion: user.watermark.version,
            watermarkEnabled: item.watermarkEnabled,
          },
        )
        link.download = item.downloadFileName || `${item.topic}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        await sleep(400)
      }
    } finally {
      setDownloadingBatch(false)
    }
  }

  async function retrySelectedBatchFailedItems() {
    if (
      !selectedBatch ||
      selectedBatch.failedCount <= 0 ||
      retryingBatchRef.current
    ) {
      return
    }

    const batchBeforeRetry = selectedBatch
    retryingBatchRef.current = true
    setRetryingBatch(true)
    setBatchesError(null)
    updateBatchInState(queueFailedBatchItemsOptimistically(batchBeforeRetry))

    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        `/api/generation-batches/${batchBeforeRetry.batchNo}/retry-failed`,
        {
          method: "POST",
        },
      )
      updateBatchInState(data.batch)
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setBatchesError("登录状态已失效，请重新登录")
      } else {
        setBatchesError(error instanceof Error ? error.message : "失败项重试失败")
      }

      try {
        const data = await apiFetch<{ batch: GenerationBatchPayload }>(
          `/api/generation-batches/${batchBeforeRetry.batchNo}`,
        )
        updateBatchInState(data.batch)
      } catch {
        updateBatchInState(batchBeforeRetry)
      }

      throw error
    } finally {
      retryingBatchRef.current = false
      setRetryingBatch(false)
    }
  }

  async function exportSelectedBatchZip() {
    if (!selectedBatch) return

    setExportingBatch(true)
    try {
      const created = await apiFetch<{ export: GenerationBatchExportPayload }>(
        `/api/generation-batches/${selectedBatch.batchNo}/exports`,
        {
          method: "POST",
        },
      )
      let exportRecord = created.export

      for (let attempt = 0; attempt < 60 && exportRecord.status === "processing"; attempt += 1) {
        await sleep(1500)
        const next = await apiFetch<{ export: GenerationBatchExportPayload }>(
          `/api/generation-batches/${selectedBatch.batchNo}/exports/${exportRecord.exportNo}`,
        )
        exportRecord = next.export
      }

      if (exportRecord.status !== "success") {
        throw new Error(exportRecord.errorMessage || "批量导出失败，请稍后重试")
      }

      const link = document.createElement("a")
      link.href = `/api/generation-batches/${selectedBatch.batchNo}/exports/${exportRecord.exportNo}/asset`
      link.download = `${selectedBatch.batchNo}.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      await refreshSelectedBatch()
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setBatchesError("登录状态已失效，请重新登录")
      } else {
        setBatchesError(error instanceof Error ? error.message : "批量导出失败")
      }
    } finally {
      setExportingBatch(false)
    }
  }

  useEffect(() => {
    if (view === "batches") {
      void loadBatches()
    }
  }, [view])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            生成历史
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            图片 {generations.length} 条 · 批次 {batches.length} 个
          </p>
        </div>
        <Tabs value={view} onValueChange={(value) => setView(value as HistoryView)}>
          <TabsList>
            <TabsTrigger value="images">按图片</TabsTrigger>
            <TabsTrigger value="batches">按批次</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {view === "images" ? (
        generations.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              你还没有生成过任何教学插画
            </p>
            <Button size="sm" variant="outline" asChild>
              <Link href="/">去生成第一张</Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table className="min-w-full">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">预览</TableHead>
                  <TableHead className="min-w-[16rem]">主题</TableHead>
                  <TableHead className="hidden md:table-cell md:min-w-[13rem]">
                    风格
                  </TableHead>
                  <TableHead className="hidden md:table-cell md:min-w-[10rem]">
                    时间
                  </TableHead>
                  <TableHead className="text-right">消耗</TableHead>
                  <TableHead className="sticky right-0 z-20 min-w-[6.5rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                    操作
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {generations.map((g) => {
                  const previewUrl =
                    g.imageUrl && g.generationNo && user
                      ? getGenerationAssetUrl(
                          g.generationNo,
                          "preview",
                          {
                            watermarkVersion: user.watermark.version,
                            watermarkEnabled: g.watermarkEnabled,
                          },
                        )
                      : null
                  const downloadUrl =
                    g.imageUrl && g.generationNo && user
                      ? getGenerationAssetUrl(
                          g.generationNo,
                          "download",
                          {
                            watermarkVersion: user.watermark.version,
                            watermarkEnabled: g.watermarkEnabled,
                          },
                        )
                      : null

                  return (
                    <TableRow key={g.id}>
                      <TableCell>
                        <div className="relative h-12 w-16 overflow-hidden rounded-md border border-border bg-secondary">
                          {previewUrl ? (
                            <GenerationPreviewImage
                              assetUrl={previewUrl}
                              fallbackSrc={g.imageUrl}
                              alt={g.topic}
                              containerClassName="rounded-md"
                              className="object-contain"
                              enablePreview
                              sizes="64px"
                            />
                          ) : (
                            <div className="grid h-full place-items-center">
                              <ImageIcon className="h-4 w-4 text-muted-foreground" />
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <div className="flex items-start gap-2">
                          {g.status === "success" ? (
                            <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-foreground/60" />
                          ) : g.status === "processing" ? (
                            <Loader2 className="mt-1 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                          ) : g.status === "queued" ? (
                            <Clock3 className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <XCircle className="mt-1 h-3.5 w-3.5 shrink-0 text-destructive" />
                          )}
                          <span className="break-words font-medium leading-6">
                            {g.topic}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground md:hidden">
                          {formatDateTime(g.createdAt)} ·{" "}
                          {getImageProviderLabel(g.provider)} · {g.style}
                          {g.batchIndex ? ` · 批量 #${g.batchIndex}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                        {getImageProviderLabel(g.provider)} · {g.style}
                        {g.batchIndex ? ` · 批量 #${g.batchIndex}` : ""}
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                        {formatDateTime(g.createdAt)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatGenerationCharge(g.cost, g.status)}
                      </TableCell>
                      <TableCell className="sticky right-0 z-10 min-w-[6.5rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                        {downloadUrl && g.status === "success" ? (
                          <Button variant="outline" size="sm" asChild>
                            <a href={downloadUrl}>
                              <Download className="h-4 w-4" />
                              下载
                            </a>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {batchesLoading ? (
            <div className="text-sm text-muted-foreground">正在加载批次…</div>
          ) : null}
          {batchesError ? (
            <div className="text-sm text-destructive">{batchesError}</div>
          ) : null}
          {batches.length === 0 && !batchesLoading ? (
            <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
              <ImageIcon className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">还没有批量生成记录</p>
              <Button size="sm" variant="outline" asChild>
                <Link href="/">去创建批次</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>批次</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">总数</TableHead>
                    <TableHead className="text-right">成功</TableHead>
                    <TableHead className="text-right">失败</TableHead>
                    <TableHead>创建时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((batch) => (
                    <TableRow key={batch.id}>
                      <TableCell>
                        <div className="font-medium">{batch.title}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {batch.batchNo} · {getImageProviderLabel(batch.provider)} ·
                          机构水印：{batch.watermarkEnabled ? "已添加" : "未添加"}
                        </div>
                      </TableCell>
                      <TableCell>{getBatchStatusLabel(batch.status)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {batch.totalCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {batch.successCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {batch.failedCount}
                      </TableCell>
                      <TableCell>{formatDateTime(batch.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void openBatchDetail(batch.batchNo)}
                        >
                          查看
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>批次详情</DialogTitle>
          </DialogHeader>
          {selectedBatch ? (
            <BatchResultPanel
              batch={selectedBatch}
              watermarkVersion={user?.watermark.version}
              downloading={downloadingBatch}
              retrying={retryingBatch}
              exporting={exportingBatch}
              onDownloadAll={downloadSelectedBatchItems}
              onRetryFailed={retrySelectedBatchFailedItems}
              onExportZip={exportSelectedBatchZip}
            />
          ) : null}
          {selectedBatch && !isTerminalBatchStatus(selectedBatch.status) ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refreshSelectedBatch()}
            >
              刷新进度
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
