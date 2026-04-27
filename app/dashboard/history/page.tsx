"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Clock3, Download, ImageIcon, Loader2, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BatchResultPanel } from "@/components/generation/batch-result-panel"
import { GenerationVariantPanel } from "@/components/generation/generation-variant-panel"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"
import { GenerationQualityFeedbackDialog } from "@/components/generation/generation-quality-feedback-dialog"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { PaginationControls } from "@/components/pagination-controls"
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
import { formatDateTime } from "@/lib/format"
import { queueFailedBatchItemsOptimistically } from "@/lib/generation-batch-state"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { getImageProviderLabel } from "@/lib/packages"
import type {
  GenerationBatchExportMode,
  GenerationBatchExportPayload,
  GenerationBatchPayload,
  GenerationBatchRetryMode,
} from "@/types/generator"
import type { PaginationMeta } from "@/types/pagination"
import type { GenerationVariantGroup } from "@/types/user"

type HistoryView = "images" | "batches"

const PAGE_SIZE = 20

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

function getGroupStatusLabel(status: string) {
  if (status === "success") return "已完成"
  if (status === "partial_success") return "部分完成"
  if (status === "failed") return "失败"
  if (status === "processing") return "生成中"
  if (status === "queued") return "排队中"
  return status
}

function getSuccessfulVariantItems(group: GenerationVariantGroup | null) {
  return (
    group?.items.filter(
      (item) => item.status === "success" && Boolean(item.imageUrl),
    ) ?? []
  )
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function getQualityRegenerationMessage(
  regenerationIndex: number | undefined,
  didRefund: boolean,
) {
  const index = regenerationIndex ?? 1
  const prefix = didRefund ? "已退回 credits" : "已记录本次反馈"
  return `${prefix}，正在免费重新生成，第 ${index}/5 次。`
}

export default function HistoryPage() {
  const { user, refresh, refreshGenerations } = useAuth()
  const [view, setView] = useState<HistoryView>("images")
  const [imageGroups, setImageGroups] = useState<GenerationVariantGroup[]>([])
  const [imageGroupsPage, setImageGroupsPage] = useState(1)
  const [imageGroupsPagination, setImageGroupsPagination] =
    useState<PaginationMeta | null>(null)
  const [generationsPagination, setGenerationsPagination] =
    useState<PaginationMeta | null>(null)
  const [imageGroupsLoading, setImageGroupsLoading] = useState(true)
  const [imageGroupsError, setImageGroupsError] = useState<string | null>(null)
  const [batches, setBatches] = useState<GenerationBatchPayload[]>([])
  const [batchesPage, setBatchesPage] = useState(1)
  const [batchesPagination, setBatchesPagination] =
    useState<PaginationMeta | null>(null)
  const [batchesLoading, setBatchesLoading] = useState(false)
  const [batchesError, setBatchesError] = useState<string | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<GenerationBatchPayload | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [imageGroupDetailOpen, setImageGroupDetailOpen] = useState(false)
  const [selectedImageGroup, setSelectedImageGroup] =
    useState<GenerationVariantGroup | null>(null)
  const [selectedImageGenerationNo, setSelectedImageGenerationNo] =
    useState<string | null>(null)
  const [downloadingBatch, setDownloadingBatch] = useState(false)
  const [downloadingImageGroup, setDownloadingImageGroup] = useState(false)
  const [retryingBatch, setRetryingBatch] = useState(false)
  const [exportingBatch, setExportingBatch] = useState(false)
  const [exportingBatchNo, setExportingBatchNo] = useState<string | null>(null)
  const [qualityFeedbackGenerationNo, setQualityFeedbackGenerationNo] =
    useState<string | null>(null)
  const [imageFeedbackMessage, setImageFeedbackMessage] = useState<string | null>(
    null,
  )
  const retryingBatchRef = useRef(false)

  function updateBatchInState(nextBatch: GenerationBatchPayload) {
    setSelectedBatch(nextBatch)
    setBatches((items) =>
      items.map((item) =>
        item.batchNo === nextBatch.batchNo ? nextBatch : item,
      ),
    )
  }

  async function loadImageGroups(nextPage = imageGroupsPage) {
    setImageGroupsLoading(true)
    setImageGroupsError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{
        generationGroups: GenerationVariantGroup[]
        generationsPagination: PaginationMeta
        generationGroupsPagination: PaginationMeta
      }>(`/api/generations?${params.toString()}`)
      if (
        data.generationGroups.length === 0 &&
        nextPage > 1 &&
        data.generationGroupsPagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setImageGroupsPage(previousPage)
        await loadImageGroups(previousPage)
        return
      }
      setImageGroups(data.generationGroups)
      setGenerationsPagination(data.generationsPagination)
      setImageGroupsPagination(data.generationGroupsPagination)
    } catch (error) {
      setImageGroupsError(
        error instanceof Error ? error.message : "生成历史加载失败",
      )
    } finally {
      setImageGroupsLoading(false)
    }
  }

  async function loadBatches(nextPage = batchesPage) {
    setBatchesLoading(true)
    setBatchesError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{
        batches: GenerationBatchPayload[]
        pagination: PaginationMeta
      }>(`/api/generation-batches?${params.toString()}`)
      if (
        data.batches.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setBatchesPage(previousPage)
        await loadBatches(previousPage)
        return
      }
      setBatches(data.batches)
      setBatchesPagination(data.pagination)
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

  function openImageGroupDetail(group: GenerationVariantGroup) {
    const firstSuccessful = getSuccessfulVariantItems(group)[0]
    setSelectedImageGroup(group)
    setSelectedImageGenerationNo(
      firstSuccessful?.generationNo ?? group.items[0]?.generationNo ?? null,
    )
    setImageGroupDetailOpen(true)
  }

  function downloadVariantItem(item: GenerationVariantPanelItem) {
    if (!user || item.status !== "success" || !item.imageUrl) return

    const link = document.createElement("a")
    link.href = getGenerationAssetUrl(item.generationNo, "download", {
      watermarkVersion: user.watermark.version,
      watermarkEnabled: item.watermarkEnabled,
    })
    link.download = item.downloadFileName || `${item.topic}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  function downloadSelectedImageVariant() {
    if (!selectedImageGroup) return
    const selected =
      selectedImageGroup.items.find(
        (item) => item.generationNo === selectedImageGenerationNo,
      ) ?? getSuccessfulVariantItems(selectedImageGroup)[0]

    if (selected) {
      downloadVariantItem(selected)
    }
  }

  async function downloadImageGroupItems(
    group: GenerationVariantGroup | null = selectedImageGroup,
  ) {
    if (!group || !user) return

    const items = getSuccessfulVariantItems(group).sort(
      (left, right) => left.variantIndex - right.variantIndex,
    )
    if (!items.length) return

    setDownloadingImageGroup(true)
    try {
      for (const item of items) {
        downloadVariantItem(item)
        await sleep(400)
      }
    } finally {
      setDownloadingImageGroup(false)
    }
  }

  async function retrySelectedBatchFailedItems(
    mode: GenerationBatchRetryMode = "retry_failed_variants",
  ) {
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
    if (mode === "retry_failed_variants" || mode === "failed_variants") {
      updateBatchInState(queueFailedBatchItemsOptimistically(batchBeforeRetry))
    }

    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        `/api/generation-batches/${batchBeforeRetry.batchNo}/retry-failed`,
        {
          method: "POST",
          body: JSON.stringify({ mode }),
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

  async function selectSelectedBatchTopicVariant(input: {
    batchIndex: number
    generationNo: string
  }) {
    if (!selectedBatch) return null

    const previousBatch = selectedBatch
    updateBatchInState({
      ...previousBatch,
      topicGroups: previousBatch.topicGroups?.map((group) =>
        group.batchIndex === input.batchIndex
          ? {
              ...group,
              selectedGenerationNo: input.generationNo,
            }
          : group,
      ),
    })

    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        `/api/generation-batches/${previousBatch.batchNo}/selected-variants`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      )
      updateBatchInState(data.batch)
      return data.batch
    } catch (error) {
      updateBatchInState(previousBatch)
      if (error instanceof ApiError && error.status === 401) {
        setBatchesError("登录状态已失效，请重新登录")
      } else {
        setBatchesError(error instanceof Error ? error.message : "候选图选择保存失败")
      }
      throw error
    }
  }

  async function exportBatchZip(
    targetBatch: GenerationBatchPayload,
    mode: GenerationBatchExportMode = "selected",
  ) {
    setExportingBatch(true)
    setExportingBatchNo(targetBatch.batchNo)
    try {
      const created = await apiFetch<{ export: GenerationBatchExportPayload }>(
        `/api/generation-batches/${targetBatch.batchNo}/exports`,
        {
          method: "POST",
          body: JSON.stringify({ mode }),
        },
      )
      let exportRecord = created.export

      for (let attempt = 0; attempt < 60 && exportRecord.status === "processing"; attempt += 1) {
        await sleep(1500)
        const next = await apiFetch<{ export: GenerationBatchExportPayload }>(
          `/api/generation-batches/${targetBatch.batchNo}/exports/${exportRecord.exportNo}`,
        )
        exportRecord = next.export
      }

      if (exportRecord.status !== "success") {
        throw new Error(exportRecord.errorMessage || "批量导出失败，请稍后重试")
      }

      const link = document.createElement("a")
      link.href = `/api/generation-batches/${targetBatch.batchNo}/exports/${exportRecord.exportNo}/asset`
      link.download = `${targetBatch.batchNo}.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      if (selectedBatch?.batchNo === targetBatch.batchNo) {
        await refreshSelectedBatch()
      } else {
        await loadBatches(batchesPage)
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setBatchesError("登录状态已失效，请重新登录")
      } else {
        setBatchesError(error instanceof Error ? error.message : "批量导出失败")
      }
    } finally {
      setExportingBatch(false)
      setExportingBatchNo(null)
    }
  }

  async function exportSelectedBatchZip(
    mode: GenerationBatchExportMode = "selected",
  ) {
    if (!selectedBatch) return
    await exportBatchZip(selectedBatch, mode)
  }

  async function refreshAfterQualityFeedback(message: string) {
    setImageFeedbackMessage(message)
    await Promise.allSettled([
      refresh(),
      refreshGenerations(),
      loadImageGroups(imageGroupsPage),
      selectedBatch ? refreshSelectedBatch() : Promise.resolve(null),
    ])
  }

  useEffect(() => {
    void loadImageGroups()
  }, [])

  useEffect(() => {
    if (view === "batches" && !batchesPagination) {
      void loadBatches()
    }
  }, [view])

  useEffect(() => {
    if (!selectedImageGroup) return
    const next = imageGroups.find(
      (group) => group.variantGroupNo === selectedImageGroup.variantGroupNo,
    )
    if (next) {
      setSelectedImageGroup(next)
    }
  }, [imageGroups, selectedImageGroup?.variantGroupNo])

  const imageGroupTotalLabel = imageGroupsPagination
    ? `${imageGroupsPagination.total} 个`
    : "加载中"
  const generationTotalLabel = generationsPagination
    ? `${generationsPagination.total} 条`
    : "加载中"
  const batchTotalLabel = batchesPagination
    ? `${batchesPagination.total} 个`
    : "切换后加载"

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            生成历史
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            候选图组 {imageGroupTotalLabel} · 图片 {generationTotalLabel} · 批次{" "}
            {batchTotalLabel}
          </p>
        </div>
        <Tabs value={view} onValueChange={(value) => setView(value as HistoryView)}>
          <TabsList>
            <TabsTrigger value="images">按候选图组</TabsTrigger>
            <TabsTrigger value="batches">按批次</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {view === "images" ? (
        imageGroupsLoading ? (
          <div className="text-sm text-muted-foreground">正在加载生成历史…</div>
        ) : imageGroupsError ? (
          <div className="text-sm text-destructive">{imageGroupsError}</div>
        ) : imageGroups.length === 0 ? (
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
          <div className="space-y-3">
            {imageFeedbackMessage ? (
              <div className="rounded-[8px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                {imageFeedbackMessage}
              </div>
            ) : null}
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <Table className="min-w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">预览</TableHead>
                    <TableHead className="min-w-[16rem]">主题</TableHead>
                    <TableHead className="hidden md:table-cell md:min-w-[11rem]">
                      候选图
                    </TableHead>
                    <TableHead className="hidden md:table-cell md:min-w-[10rem]">
                      时间
                    </TableHead>
                    <TableHead className="text-right">消耗</TableHead>
                    <TableHead className="sticky right-0 z-20 min-w-[12rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                      操作
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {imageGroups.map((group) => {
                    const successfulItems = getSuccessfulVariantItems(group)
                    const previewItems = successfulItems.slice(0, 4)
                    const hasDownload = successfulItems.length > 0

                    return (
                      <TableRow key={group.variantGroupNo}>
                        <TableCell>
                          <div className="grid h-16 w-24 grid-cols-2 gap-1 overflow-hidden rounded-md border border-border bg-secondary p-1">
                            {previewItems.length > 0 ? (
                              previewItems.map((item) => (
                                <div
                                  key={item.generationNo}
                                  className="relative overflow-hidden rounded-[4px] bg-background"
                                >
                                  <GenerationPreviewImage
                                    assetUrl={
                                      user
                                        ? getGenerationAssetUrl(
                                            item.generationNo,
                                            "preview",
                                            {
                                              watermarkVersion: user.watermark.version,
                                              watermarkEnabled: item.watermarkEnabled,
                                            },
                                          )
                                        : null
                                    }
                                    fallbackSrc={item.imageUrl}
                                    alt={item.topic}
                                    className="object-contain"
                                    sizes="48px"
                                  />
                                </div>
                              ))
                            ) : (
                              <div className="col-span-2 grid h-full place-items-center">
                                <ImageIcon className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex items-start gap-2">
                            {group.status === "success" ? (
                              <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-foreground/60" />
                            ) : group.status === "processing" ? (
                              <Loader2 className="mt-1 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                            ) : group.status === "queued" ? (
                              <Clock3 className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <XCircle className="mt-1 h-3.5 w-3.5 shrink-0 text-destructive" />
                            )}
                            <span className="break-words font-medium leading-6">
                              {group.topic}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground md:hidden">
                            {group.variantCount}x 候选图 · 成功 {group.successCount} /
                            失败 {group.failedCount} · {formatDateTime(group.createdAt)}
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                          <div>
                            {group.variantCount}x 候选图 · {getGroupStatusLabel(group.status)}
                          </div>
                          <div className="mt-0.5 text-xs">
                            成功 {group.successCount} / 失败 {group.failedCount}
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                          {formatDateTime(group.createdAt)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          <div>-{group.totalCostCredits}</div>
                          {group.refundedCredits > 0 ? (
                            <div className="text-xs">退回 {group.refundedCredits}</div>
                          ) : null}
                        </TableCell>
                        <TableCell className="sticky right-0 z-10 min-w-[12rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openImageGroupDetail(group)}
                            >
                              查看
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!hasDownload || downloadingImageGroup}
                              onClick={() => void downloadImageGroupItems(group)}
                            >
                              <Download className="h-4 w-4" />
                              下载全部
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              {imageGroupsPagination ? (
                <PaginationControls
                  pagination={imageGroupsPagination}
                  disabled={imageGroupsLoading}
                  onPageChange={(nextPage) => {
                    setImageGroupsPage(nextPage)
                    void loadImageGroups(nextPage)
                  }}
                />
              ) : null}
            </div>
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
                    <TableHead className="text-right">规模</TableHead>
                    <TableHead className="text-right">可用 / 成功</TableHead>
                    <TableHead className="text-right">失败 / 处理中</TableHead>
                    <TableHead className="text-right">消耗</TableHead>
                    <TableHead>创建时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((batch) => {
                    const topicCount =
                      batch.topicCount ?? batch.topicGroups?.length ?? batch.totalCount
                    const variantCount =
                      batch.variantCount ?? batch.topicGroups?.[0]?.variantCount ?? 1
                    const totalVariantCount =
                      batch.totalVariantCount ?? batch.totalCount
                    const availableTopicCount =
                      batch.availableTopicCount ??
                      batch.topicGroups?.filter((group) => group.successCount > 0).length ??
                      batch.successCount
                    const activeCount = batch.queuedCount + batch.processingCount

                    return (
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
                          <div>{topicCount} 主题</div>
                          <div className="text-xs text-muted-foreground">
                            每主题 {variantCount}x · 共 {totalVariantCount} 张
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div>{availableTopicCount}/{topicCount} 主题</div>
                          <div className="text-xs text-muted-foreground">
                            成功 {batch.successCount} 张
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div>失败 {batch.failedCount} 张</div>
                          <div className="text-xs text-muted-foreground">
                            处理中 {activeCount} 张
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div>-{batch.totalCostCredits}</div>
                          {batch.refundedCredits > 0 ? (
                            <div className="text-xs text-muted-foreground">
                              退回 {batch.refundedCredits}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>{formatDateTime(batch.createdAt)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={
                                availableTopicCount <= 0 ||
                                exportingBatchNo === batch.batchNo
                              }
                              onClick={() => void exportBatchZip(batch, "selected")}
                            >
                              <Download className="h-4 w-4" />
                              {exportingBatchNo === batch.batchNo
                                ? "打包中"
                                : "已选 ZIP"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void openBatchDetail(batch.batchNo)}
                            >
                              查看
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              {batchesPagination ? (
                <PaginationControls
                  pagination={batchesPagination}
                  disabled={batchesLoading}
                  onPageChange={(nextPage) => {
                    setBatchesPage(nextPage)
                    void loadBatches(nextPage)
                  }}
                />
              ) : null}
            </div>
          )}
        </div>
      )}

      <Dialog open={imageGroupDetailOpen} onOpenChange={setImageGroupDetailOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>候选图详情</DialogTitle>
          </DialogHeader>
          {selectedImageGroup ? (
            <GenerationVariantPanel
              items={selectedImageGroup.items}
              selectedGenerationNo={selectedImageGenerationNo}
              watermarkVersion={user?.watermark.version}
              styleLabel={`${getImageProviderLabel(selectedImageGroup.provider)} · ${
                selectedImageGroup.style
              }`}
              totalCostCredits={selectedImageGroup.totalCostCredits}
              downloadingAll={downloadingImageGroup}
              onSelect={setSelectedImageGenerationNo}
              onUnavailableSelect={(item) => {
                setImageFeedbackMessage(
                  item.status === "failed"
                    ? item.errorMessage || "这张候选图生成失败，已退回 credits"
                    : "这张候选图还在生成中",
                )
              }}
              onDownloadCurrent={downloadSelectedImageVariant}
              onDownloadAll={() => void downloadImageGroupItems()}
              onQualityFeedback={setQualityFeedbackGenerationNo}
            />
          ) : null}
        </DialogContent>
      </Dialog>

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
              onExportAllSuccessZip={() => exportSelectedBatchZip("all_success")}
              onSelectTopicVariant={selectSelectedBatchTopicVariant}
              onQualityFeedback={setQualityFeedbackGenerationNo}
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

      <GenerationQualityFeedbackDialog
        open={Boolean(qualityFeedbackGenerationNo)}
        generationNo={qualityFeedbackGenerationNo}
        defaultEmail={user?.email}
        defaultPhone={user?.phone}
        onOpenChange={(open) => {
          if (!open) setQualityFeedbackGenerationNo(null)
        }}
        onRegenerationCreated={(generation, context) => {
          setQualityFeedbackGenerationNo(null)
          void refreshAfterQualityFeedback(
            getQualityRegenerationMessage(
              generation.regenerationIndex,
              context.didRefund,
            ),
          )
        }}
        onContactSubmitted={() => {
          setQualityFeedbackGenerationNo(null)
          void refreshAfterQualityFeedback("已记录，处理完成后会通知你。")
        }}
      />
    </div>
  )
}
