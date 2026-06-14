"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  BookOpenText,
  CheckCircle2,
  Clock3,
  ImageIcon,
  ListFilter,
  Loader2,
  XCircle,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BatchResultPanel } from "@/components/generation/batch-result-panel"
import { GenerationDownloadMenu } from "@/components/generation/generation-download-menu"
import { GenerationVariantPanel } from "@/components/generation/generation-variant-panel"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"
import { GenerationQualityFeedbackDialog } from "@/components/generation/generation-quality-feedback-dialog"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { MascotEmptyState } from "@/components/mascot-empty-state"
import { MobileStatusPill } from "@/components/mobile/mobile-shell"
import { PaginationControls } from "@/components/pagination-controls"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ApiError, apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { formatDateTime } from "@/lib/format"
import { queueFailedBatchItemsOptimistically } from "@/lib/generation-batch-state"
import {
  downloadFileFromResponse,
  toQrDownloadFileName,
} from "@/lib/download-file"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { getImageProviderLabel } from "@/lib/packages"
import { cn } from "@/lib/utils"
import type {
  GenerationBatchExportMode,
  GenerationBatchExportPayload,
  GenerationBatchPayload,
  GenerationBatchRetryMode,
} from "@/types/generator"
import type { LayerDemoHistoryRecord } from "@/types/layer-demo"
import type { PaginationMeta } from "@/types/pagination"
import type { GenerationVariantGroup } from "@/types/user"

type HistoryView = "images" | "batches" | "layerDemos"
type HistoryStatusFilter = "all" | "success" | "processing" | "failed"
type HistoryGenerationTypeFilter = "all" | "image" | "vocab_card"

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

function getLayerDemoStatusLabel(status: string) {
  if (status === "ready") return "已完成"
  if (status === "partial_ready") return "部分完成"
  if (status === "root_ready") return "根页完成"
  if (status === "paused") return "已暂停"
  if (status === "failed") return "失败"
  if (status === "queued") return "排队中"
  return "生成中"
}

function getLayerDemoStatusSummary(item: LayerDemoHistoryRecord) {
  if (item.status === "failed") {
    return item.errorMessage || "根页不可用，请重试"
  }
  if (item.status === "paused") {
    return (
      item.lastProgressMessage ||
      item.statusSnapshot?.lastProgressMessage ||
      "后续增强已暂停，可稍后继续生成"
    )
  }
  if (item.status === "partial_ready") {
    const failedCount = item.retryableFailedJobCount ?? 0
    if (failedCount > 0) {
      return `根页可学习，${failedCount} 个增强任务失败，可继续或重试`
    }
    return (
      item.lastProgressMessage ||
      item.statusSnapshot?.lastProgressMessage ||
      "根页可学习，但后续增强尚未全部完成"
    )
  }
  if (item.status === "root_ready") {
    return (
      item.lastProgressMessage ||
      item.statusSnapshot?.lastProgressMessage ||
      "根页已经可学习，后台仍在继续补充增强效果"
    )
  }
  if (item.status === "ready") {
    return "当前计划中的页面与增强任务已处理完成"
  }
  return "正在生成根页和可点击物品"
}

function getSuccessfulVariantItems(group: GenerationVariantGroup | null) {
  return (
    group?.items.filter(
      (item) => item.status === "success" && Boolean(item.imageUrl),
    ) ?? []
  )
}

function matchesHistoryStatus(status: string, filter: HistoryStatusFilter) {
  if (filter === "all") return true
  if (filter === "success") {
    return (
      status === "success" ||
      status === "partial_success" ||
      status === "ready" ||
      status === "root_ready" ||
      status === "partial_ready"
    )
  }
  if (filter === "processing") {
    return status === "queued" || status === "processing"
  }
  return status === "failed" || status === "cancelled"
}

function getHistoryStatusFilterLabel(filter: HistoryStatusFilter) {
  if (filter === "success") return "已完成"
  if (filter === "processing") return "进行中"
  if (filter === "failed") return "失败"
  return "全部状态"
}

function getGenerationTypeLabel(type?: string | null) {
  if (type === "image") return "通用图片"
  return "单词卡"
}

function getHistoryPreviewGridClassName(
  previewCount: number,
  className: string,
) {
  return cn(
    className,
    "grid auto-rows-fr overflow-hidden border border-border bg-secondary p-1",
    previewCount > 1 ? "grid-cols-2" : "grid-cols-1",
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
  const [statusFilter, setStatusFilter] =
    useState<HistoryStatusFilter>("all")
  const [generationTypeFilter, setGenerationTypeFilter] =
    useState<HistoryGenerationTypeFilter>("all")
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
  const [layerDemoSessions, setLayerDemoSessions] = useState<
    LayerDemoHistoryRecord[]
  >([])
  const [layerDemoSessionsPage, setLayerDemoSessionsPage] = useState(1)
  const [layerDemoSessionsPagination, setLayerDemoSessionsPagination] =
    useState<PaginationMeta | null>(null)
  const [layerDemoSessionsLoading, setLayerDemoSessionsLoading] =
    useState(false)
  const [layerDemoSessionsError, setLayerDemoSessionsError] =
    useState<string | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<GenerationBatchPayload | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [imageGroupDetailOpen, setImageGroupDetailOpen] = useState(false)
  const [selectedImageGroup, setSelectedImageGroup] =
    useState<GenerationVariantGroup | null>(null)
  const [selectedImageGenerationNo, setSelectedImageGenerationNo] =
    useState<string | null>(null)
  const [downloadingBatch, setDownloadingBatch] = useState(false)
  const [downloadingImageGroup, setDownloadingImageGroup] = useState(false)
  const [downloadingImageQr, setDownloadingImageQr] = useState(false)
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
      if (generationTypeFilter !== "all") {
        params.set("generationType", generationTypeFilter)
      }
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
      if (generationTypeFilter !== "all") {
        params.set("generationType", generationTypeFilter)
      }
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

  async function loadLayerDemoSessions(nextPage = layerDemoSessionsPage) {
    setLayerDemoSessionsLoading(true)
    setLayerDemoSessionsError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{
        sessions: LayerDemoHistoryRecord[]
        pagination: PaginationMeta
      }>(`/api/layer-demo/sessions?${params.toString()}`)
      if (
        data.sessions.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setLayerDemoSessionsPage(previousPage)
        await loadLayerDemoSessions(previousPage)
        return
      }
      setLayerDemoSessions(data.sessions)
      setLayerDemoSessionsPagination(data.pagination)
    } catch (error) {
      setLayerDemoSessionsError(
        error instanceof Error ? error.message : "互动图解书历史加载失败",
      )
    } finally {
      setLayerDemoSessionsLoading(false)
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
        link.download = item.downloadFileName || `${item.title ?? item.topic}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        await sleep(400)
      }
    } finally {
      setDownloadingBatch(false)
    }
  }

  async function downloadSelectedBatchItemsWithQr() {
    if (!selectedBatch || !user || downloadingBatch) return
    if (selectedBatch.generationType === "image") return
    const items = selectedBatch.items
      .filter((item) => item.status === "success" && item.generationNo)
      .sort((a, b) => a.batchIndex - b.batchIndex)

    setDownloadingBatch(true)
    setBatchesError(null)
    try {
      for (const item of items) {
        await downloadFileFromResponse(
          getGenerationAssetUrl(item.generationNo, "download-qr", {
            watermarkVersion: user.watermark.version,
            watermarkEnabled: item.watermarkEnabled,
          }),
          toQrDownloadFileName(
            item.downloadFileName || `${item.title ?? item.topic}.png`,
          ),
        )
        await sleep(400)
      }
      await refresh()
    } catch (error) {
      setBatchesError(error instanceof Error ? error.message : "二维码图片下载失败")
    } finally {
      setDownloadingBatch(false)
    }
  }

  async function downloadBatchItemsWithQr(targetBatch: GenerationBatchPayload) {
    if (!user || exportingBatchNo) return
    if (targetBatch.generationType === "image") return
    const items = targetBatch.items
      .filter((item) => item.status === "success" && item.generationNo)
      .sort((a, b) => a.batchIndex - b.batchIndex)
    if (!items.length) return

    setExportingBatchNo(targetBatch.batchNo)
    setBatchesError(null)
    try {
      for (const item of items) {
        await downloadFileFromResponse(
          getGenerationAssetUrl(item.generationNo, "download-qr", {
            watermarkVersion: user.watermark.version,
            watermarkEnabled: item.watermarkEnabled,
          }),
          toQrDownloadFileName(
            item.downloadFileName || `${item.title ?? item.topic}.png`,
          ),
        )
        await sleep(400)
      }
      await refresh()
    } catch (error) {
      setBatchesError(error instanceof Error ? error.message : "二维码图片下载失败")
    } finally {
      setExportingBatchNo(null)
    }
  }

  function openImageGroupDetail(group: GenerationVariantGroup) {
    const firstSuccessful = getSuccessfulVariantItems(group)[0]
    setSelectedImageGroup(group)
    setImageFeedbackMessage(null)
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
    link.download = item.downloadFileName || `${item.title ?? item.topic}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function downloadVariantItemWithQr(item: GenerationVariantPanelItem) {
    if (!user || item.status !== "success" || !item.imageUrl || downloadingImageQr) return
    if (item.generationType === "image") return

    const baseFileName = item.downloadFileName || `${item.title ?? item.topic}.png`
    setDownloadingImageQr(true)
    setImageFeedbackMessage(null)
    try {
      await downloadFileFromResponse(
        getGenerationAssetUrl(item.generationNo, "download-qr", {
          watermarkVersion: user.watermark.version,
          watermarkEnabled: item.watermarkEnabled,
        }),
        toQrDownloadFileName(baseFileName),
      )
      await refresh()
    } catch (error) {
      setImageFeedbackMessage(
        error instanceof Error ? error.message : "二维码图片下载失败",
      )
    } finally {
      setDownloadingImageQr(false)
    }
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

  async function downloadSelectedImageVariantWithQr() {
    if (!selectedImageGroup) return
    const selected =
      selectedImageGroup.items.find(
        (item) => item.generationNo === selectedImageGenerationNo,
      ) ?? getSuccessfulVariantItems(selectedImageGroup)[0]

    if (selected) {
      await downloadVariantItemWithQr(selected)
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

  async function downloadImageGroupItemsWithQr(
    group: GenerationVariantGroup | null = selectedImageGroup,
  ) {
    if (!group || !user || downloadingImageGroup) return
    if (group.generationType === "image") return

    const items = getSuccessfulVariantItems(group).sort(
      (left, right) => left.variantIndex - right.variantIndex,
    )
    if (!items.length) return

    setDownloadingImageGroup(true)
    setImageFeedbackMessage(null)
    try {
      for (const item of items) {
        await downloadFileFromResponse(
          getGenerationAssetUrl(item.generationNo, "download-qr", {
            watermarkVersion: user.watermark.version,
            watermarkEnabled: item.watermarkEnabled,
          }),
          toQrDownloadFileName(
            item.downloadFileName || `${item.title ?? item.topic}.png`,
          ),
        )
        await sleep(400)
      }
      await refresh()
    } catch (error) {
      setImageFeedbackMessage(
        error instanceof Error ? error.message : "二维码图片下载失败",
      )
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
    setImageGroupsPage(1)
    void loadImageGroups(1)
  }, [generationTypeFilter])

  useEffect(() => {
    if (view === "batches" && !batchesPagination) {
      void loadBatches()
    }
    if (view === "layerDemos" && !layerDemoSessionsPagination) {
      void loadLayerDemoSessions()
    }
  }, [view])

  useEffect(() => {
    if (view === "batches") {
      setBatchesPage(1)
      void loadBatches(1)
    }
  }, [generationTypeFilter])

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
  const layerDemoTotalLabel = layerDemoSessionsPagination
    ? `${layerDemoSessionsPagination.total} 个`
    : "切换后加载"
  const filteredImageGroups = imageGroups.filter((group) =>
    matchesHistoryStatus(group.status, statusFilter),
  )
  const filteredBatches = batches.filter((batch) =>
    matchesHistoryStatus(batch.status, statusFilter),
  )
  const filteredLayerDemoSessions = layerDemoSessions.filter((item) =>
    matchesHistoryStatus(item.status, statusFilter),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            生成历史
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            候选图组 {imageGroupTotalLabel} · 图片 {generationTotalLabel} · 批次{" "}
            {batchTotalLabel} · 互动图解书 {layerDemoTotalLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={view} onValueChange={(value) => setView(value as HistoryView)}>
            <TabsList>
              <TabsTrigger value="images">按候选图组</TabsTrigger>
              <TabsTrigger value="batches">按批次</TabsTrigger>
              <TabsTrigger value="layerDemos">互动图解书</TabsTrigger>
            </TabsList>
          </Tabs>
          {view !== "layerDemos" ? (
            <Tabs
              value={generationTypeFilter}
              onValueChange={(value) =>
                setGenerationTypeFilter(value as HistoryGenerationTypeFilter)
              }
            >
              <TabsList>
                <TabsTrigger value="all">全部类型</TabsTrigger>
                <TabsTrigger value="image">通用图片</TabsTrigger>
                <TabsTrigger value="vocab_card">单词卡</TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
          <Sheet>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-full md:hidden"
              >
                <ListFilter className="h-4 w-4" />
                {getHistoryStatusFilterLabel(statusFilter)}
              </Button>
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="rounded-t-[1.35rem] border-[#dfd0b8] bg-[#fffaf1] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
            >
              <SheetHeader className="px-5 pb-2 pt-5 text-left">
                <SheetTitle>筛选历史记录</SheetTitle>
                <SheetDescription>
                  按当前页记录状态快速收拢列表。
                </SheetDescription>
              </SheetHeader>
              <div className="grid gap-2 px-5 pb-5">
                {(["all", "success", "processing", "failed"] as const).map(
                  (filter) => (
                    <button
                      key={filter}
                      type="button"
                      className={
                        statusFilter === filter
                          ? "rounded-2xl border border-[#1c1917] bg-[#1c1917] px-4 py-3 text-left text-sm font-medium text-white"
                          : "rounded-2xl border border-[#eadcc7] bg-white/72 px-4 py-3 text-left text-sm font-medium text-[#1c1917]"
                      }
                      onClick={() => setStatusFilter(filter)}
                    >
                      {getHistoryStatusFilterLabel(filter)}
                    </button>
                  ),
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {view === "images" ? (
        imageGroupsLoading ? (
          <div className="text-sm text-muted-foreground">正在加载生成历史…</div>
        ) : imageGroupsError ? (
          <div className="text-sm text-destructive">{imageGroupsError}</div>
        ) : imageGroups.length === 0 ? (
          <MascotEmptyState
            className="py-12 md:py-16"
            title="还没有生成记录"
            description="在首页输入 prompt，园丁鸟会帮你整理画面并生成图片；也可以进入单词卡模式制作教学词卡。"
            action={
              <Button size="sm" variant="outline" asChild>
                <Link href="/">去生成第一张</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {imageFeedbackMessage ? (
              <div className="rounded-[8px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                {imageFeedbackMessage}
              </div>
            ) : null}
            <div className="space-y-3 md:hidden">
              {filteredImageGroups.map((group) => {
                const successfulItems = getSuccessfulVariantItems(group)
                const previewItems = successfulItems.slice(0, 4)
                const hasDownload = successfulItems.length > 0
                const statusTone =
                  group.status === "success"
                    ? "success"
                    : group.status === "failed"
                      ? "danger"
                      : group.status === "partial_success"
                        ? "warning"
                        : "neutral"

                return (
                  <article
                    key={group.variantGroupNo}
                    className="overflow-hidden rounded-[1.25rem] border border-border bg-card shadow-sm"
                  >
                    <button
                      type="button"
                      className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)] gap-3 p-3 text-left"
                      onClick={() => openImageGroupDetail(group)}
                    >
                      <div
                        className={getHistoryPreviewGridClassName(
                          previewItems.length,
                          "h-24 gap-1 rounded-xl",
                        )}
                      >
                        {previewItems.length > 0 ? (
                          previewItems.map((item) => (
                            <div
                              key={item.generationNo}
                              className="relative overflow-hidden rounded-[6px] bg-background"
                            >
                              <GenerationPreviewImage
                                assetUrl={
                                  user
                                    ? getGenerationAssetUrl(
                                        item.generationNo,
                                        "preview",
                                        {
                                          watermarkVersion:
                                            user.watermark.version,
                                          watermarkEnabled:
                                            item.watermarkEnabled,
                                        },
                                      )
                                    : null
                                }
                                fallbackSrc={item.imageUrl}
                                alt={item.title ?? item.topic}
                                className="object-cover"
                                sizes="52px"
                              />
                            </div>
                          ))
                        ) : (
                          <div className="grid h-full place-items-center">
                            <ImageIcon className="h-5 w-5 text-muted-foreground" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <MobileStatusPill tone={statusTone}>
                            {getGroupStatusLabel(group.status)}
                          </MobileStatusPill>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            -{group.totalCostCredits}
                          </span>
                        </div>
                        <div className="mt-2 line-clamp-2 text-sm font-semibold leading-5">
                          {group.title ?? group.topic}
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-xs leading-5 text-muted-foreground">
                          <div>{getGenerationTypeLabel(group.generationType)}</div>
                          <div>
                            {group.variantCount}x 候选图 · 成功{" "}
                            {group.successCount} / 失败 {group.failedCount}
                          </div>
                          <div>{formatDateTime(group.createdAt)}</div>
                          {group.refundedCredits > 0 ? (
                            <div>已退回 {group.refundedCredits} credits</div>
                          ) : null}
                        </div>
                      </div>
                    </button>
                    <div className="flex gap-2 border-t border-border px-3 py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 rounded-full"
                        onClick={() => openImageGroupDetail(group)}
                      >
                        查看
                      </Button>
                      <GenerationDownloadMenu
                        mode="all"
                        className="flex-1 rounded-full"
                        disabled={!hasDownload || downloadingImageGroup}
                        loading={downloadingImageGroup}
                        onDownloadImage={() => void downloadImageGroupItems(group)}
                        onDownloadAudioImage={
                          group.generationType === "image"
                            ? undefined
                            : () => void downloadImageGroupItemsWithQr(group)
                        }
                        showAudioImage={group.generationType !== "image"}
                      />
                    </div>
                  </article>
                )
              })}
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

            <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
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
                  {filteredImageGroups.map((group) => {
                    const successfulItems = getSuccessfulVariantItems(group)
                    const previewItems = successfulItems.slice(0, 4)
                    const hasDownload = successfulItems.length > 0

                    return (
                      <TableRow key={group.variantGroupNo}>
                        <TableCell>
                          <div
                            className={getHistoryPreviewGridClassName(
                              previewItems.length,
                              "h-16 w-24 gap-1 rounded-md",
                            )}
                          >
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
                                    alt={item.title ?? item.topic}
                                    className="object-contain"
                                    sizes="48px"
                                  />
                                </div>
                              ))
                            ) : (
                              <div className="grid h-full place-items-center">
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
                              {group.title ?? group.topic}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {getGenerationTypeLabel(group.generationType)}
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
                            <GenerationDownloadMenu
                              mode="all"
                              disabled={!hasDownload || downloadingImageGroup}
                              loading={downloadingImageGroup}
                              onDownloadImage={() => void downloadImageGroupItems(group)}
                              onDownloadAudioImage={
                                group.generationType === "image"
                                  ? undefined
                                  : () => void downloadImageGroupItemsWithQr(group)
                              }
                              showAudioImage={group.generationType !== "image"}
                            />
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
      ) : view === "batches" ? (
        <div className="space-y-3">
          {batchesLoading ? (
            <div className="text-sm text-muted-foreground">正在加载批次…</div>
          ) : null}
          {batchesError ? (
            <div className="text-sm text-destructive">{batchesError}</div>
          ) : null}
          {batches.length === 0 && !batchesLoading ? (
            <MascotEmptyState
              title="还没有批量生成记录"
              description="每行一个提示词，完成后可以在这里查看进度并下载。"
              action={
                <Button size="sm" variant="outline" className="rounded-full" asChild>
                  <Link href="/">去创建批次</Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredBatches.map((batch) => {
                  const topicCount =
                    batch.topicCount ?? batch.topicGroups?.length ?? batch.totalCount
                  const variantCount =
                    batch.variantCount ?? batch.topicGroups?.[0]?.variantCount ?? 1
                  const totalVariantCount =
                    batch.totalVariantCount ?? batch.totalCount
                  const availableTopicCount =
                    batch.availableTopicCount ??
                    batch.topicGroups?.filter((group) => group.successCount > 0)
                      .length ??
                    batch.successCount
                  const activeCount = batch.queuedCount + batch.processingCount
                  const statusTone =
                    batch.status === "success"
                      ? "success"
                      : batch.status === "failed" || batch.status === "cancelled"
                        ? "danger"
                        : batch.status === "partial_success"
                          ? "warning"
                          : "neutral"

                  return (
                    <article
                      key={batch.batchNo}
                      className="rounded-[1.25rem] border border-border bg-card p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="line-clamp-2 text-sm font-semibold leading-5">
                            {batch.title}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {batch.batchNo}
                          </div>
                        </div>
                        <MobileStatusPill tone={statusTone}>
                          {getBatchStatusLabel(batch.status)}
                        </MobileStatusPill>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-secondary/50 px-3 py-2">
                          <div className="text-muted-foreground">规模</div>
                          <div className="mt-1 font-medium">
                            {topicCount} 主题 · {totalVariantCount} 张
                          </div>
                        </div>
                        <div className="rounded-xl bg-secondary/50 px-3 py-2">
                          <div className="text-muted-foreground">可用主题</div>
                          <div className="mt-1 font-medium">
                            {availableTopicCount}/{topicCount}
                          </div>
                        </div>
                        <div className="rounded-xl bg-secondary/50 px-3 py-2">
                          <div className="text-muted-foreground">失败/处理中</div>
                          <div className="mt-1 font-medium">
                            {batch.failedCount} / {activeCount}
                          </div>
                        </div>
                        <div className="rounded-xl bg-secondary/50 px-3 py-2">
                          <div className="text-muted-foreground">消耗</div>
                          <div className="mt-1 font-medium">
                            -{batch.totalCostCredits}
                            {batch.refundedCredits > 0
                              ? ` · 退 ${batch.refundedCredits}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 text-xs leading-5 text-muted-foreground">
                        每主题 {variantCount}x · {getImageProviderLabel(batch.provider)} ·
                        机构水印：{batch.watermarkEnabled ? "已添加" : "未添加"} ·{" "}
                        {formatDateTime(batch.createdAt)}
                      </div>

                      <div className="mt-4 flex gap-2">
                        <GenerationDownloadMenu
                          mode="all"
                          className="flex-1 rounded-full"
                          disabled={
                            availableTopicCount <= 0 ||
                            exportingBatchNo === batch.batchNo
                          }
                          loading={exportingBatchNo === batch.batchNo}
                          onDownloadImage={() =>
                            void exportBatchZip(batch, "all_success")
                          }
                          onDownloadAudioImage={
                            batch.generationType === "image"
                              ? undefined
                              : () => void downloadBatchItemsWithQr(batch)
                          }
                          showAudioImage={batch.generationType !== "image"}
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 rounded-full"
                          onClick={() => void openBatchDetail(batch.batchNo)}
                        >
                          查看
                        </Button>
                      </div>
                    </article>
                  )
                })}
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

              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <Table className="min-w-[66rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>批次</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">规模</TableHead>
                      <TableHead className="text-right">可用 / 成功</TableHead>
                      <TableHead className="text-right">失败 / 处理中</TableHead>
                      <TableHead className="text-right">消耗</TableHead>
                      <TableHead>创建时间</TableHead>
                      <TableHead className="sticky right-0 z-20 min-w-[10rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                        操作
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBatches.map((batch) => {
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
                        <TableRow key={batch.batchNo}>
                          <TableCell>
                            <div className="font-medium">{batch.title}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {batch.batchNo} · {getImageProviderLabel(batch.provider)} ·
                              机构水印：{batch.watermarkEnabled ? "已添加" : "未添加"}
                              · {getGenerationTypeLabel(batch.generationType)}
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
                          <TableCell className="sticky right-0 z-10 min-w-[10rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                            <div className="flex flex-wrap justify-end gap-2">
                              <GenerationDownloadMenu
                                mode="all"
                                disabled={
                                  availableTopicCount <= 0 ||
                                  exportingBatchNo === batch.batchNo
                                }
                                loading={exportingBatchNo === batch.batchNo}
                                onDownloadImage={() =>
                                  void exportBatchZip(batch, "all_success")
                                }
                                onDownloadAudioImage={
                                  batch.generationType === "image"
                                    ? undefined
                                    : () => void downloadBatchItemsWithQr(batch)
                                }
                                showAudioImage={batch.generationType !== "image"}
                              />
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
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {layerDemoSessionsLoading ? (
            <div className="text-sm text-muted-foreground">
              正在加载互动图解书…
            </div>
          ) : null}
          {layerDemoSessionsError ? (
            <div className="text-sm text-destructive">
              {layerDemoSessionsError}
            </div>
          ) : null}
          {layerDemoSessions.length === 0 && !layerDemoSessionsLoading ? (
            <MascotEmptyState
              title="还没有互动图解书历史"
              description="在互动图解书页面生成后，登录账号会在这里保存记录。"
              action={
                <Button size="sm" variant="outline" className="rounded-full" asChild>
                  <Link href="/layer-demo">去生成图解书</Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredLayerDemoSessions.map((item) => {
                  const statusTone =
                    item.status === "ready" ||
                    item.status === "root_ready" ||
                    item.status === "partial_ready"
                      ? "success"
                      : item.status === "failed"
                        ? "danger"
                        : "neutral"

                  return (
                    <article
                      key={item.sessionId}
                      className="overflow-hidden rounded-[1.25rem] border border-border bg-card shadow-sm"
                    >
                      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 p-3">
                        <div className="relative h-24 overflow-hidden rounded-xl border border-border bg-secondary">
                          {item.previewImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.previewImageUrl}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="grid h-full place-items-center">
                              <BookOpenText className="h-5 w-5 text-muted-foreground" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <MobileStatusPill tone={statusTone}>
                              {getLayerDemoStatusLabel(item.status)}
                            </MobileStatusPill>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {item.nodeCount} 层
                            </span>
                          </div>
                          <div className="mt-2 line-clamp-2 text-sm font-semibold leading-5">
                            {item.title || item.prompt}
                          </div>
                          <div className="mt-1.5 space-y-0.5 text-xs leading-5 text-muted-foreground">
                            <div>{item.hotspotCount} 个可点物品</div>
                            <div className="line-clamp-2">
                              {getLayerDemoStatusSummary(item)}
                            </div>
                            <div>{formatDateTime(item.updatedAt)}</div>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 border-t border-border px-3 py-3">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 rounded-full"
                          asChild
                        >
                          <Link href={`/layer-demo?sessionId=${item.sessionId}`}>
                            打开
                          </Link>
                        </Button>
                      </div>
                    </article>
                  )
                })}
                {layerDemoSessionsPagination ? (
                  <PaginationControls
                    pagination={layerDemoSessionsPagination}
                    disabled={layerDemoSessionsLoading}
                    onPageChange={(nextPage) => {
                      setLayerDemoSessionsPage(nextPage)
                      void loadLayerDemoSessions(nextPage)
                    }}
                  />
                ) : null}
              </div>

              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <Table className="min-w-full">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-32">预览</TableHead>
                      <TableHead className="min-w-[18rem]">图解书</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">规模</TableHead>
                      <TableHead>更新时间</TableHead>
                      <TableHead className="sticky right-0 z-20 min-w-[8rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                        操作
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLayerDemoSessions.map((item) => (
                      <TableRow key={item.sessionId}>
                        <TableCell>
                          <div className="relative h-16 w-28 overflow-hidden rounded-md border border-border bg-secondary">
                            {item.previewImageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.previewImageUrl}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="grid h-full place-items-center">
                                <BookOpenText className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="font-medium leading-6">
                            {item.title || item.prompt}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {item.sessionId}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {getLayerDemoStatusSummary(item)}
                          </div>
                          {item.errorMessage ? (
                            <div className="mt-1 text-xs text-destructive">
                              {item.errorMessage}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>{getLayerDemoStatusLabel(item.status)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div>{item.nodeCount} 层页面</div>
                          <div className="text-xs text-muted-foreground">
                            {item.hotspotCount} 个可点物品
                          </div>
                        </TableCell>
                        <TableCell>{formatDateTime(item.updatedAt)}</TableCell>
                        <TableCell className="sticky right-0 z-10 bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/layer-demo?sessionId=${item.sessionId}`}>
                              打开
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {layerDemoSessionsPagination ? (
                  <PaginationControls
                    pagination={layerDemoSessionsPagination}
                    disabled={layerDemoSessionsLoading}
                    onPageChange={(nextPage) => {
                      setLayerDemoSessionsPage(nextPage)
                      void loadLayerDemoSessions(nextPage)
                    }}
                  />
                ) : null}
              </div>
            </>
          )}
        </div>
      )}

      <Dialog open={imageGroupDetailOpen} onOpenChange={setImageGroupDetailOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto p-3 sm:max-w-5xl sm:p-6">
          <DialogHeader>
            <DialogTitle>候选图详情</DialogTitle>
          </DialogHeader>
          {selectedImageGroup ? (
            <>
              {imageFeedbackMessage ? (
                <div className="rounded-[8px] border border-border bg-background px-4 py-3 text-sm text-muted-foreground">
                  {imageFeedbackMessage}
                </div>
              ) : null}
              <GenerationVariantPanel
                items={selectedImageGroup.items}
                selectedGenerationNo={selectedImageGenerationNo}
                watermarkVersion={user?.watermark.version}
                styleLabel={`${getImageProviderLabel(selectedImageGroup.provider)} · ${
                  selectedImageGroup.style
                }`}
                resultMode={
                  selectedImageGroup.generationType === "image"
                    ? "image"
                    : "vocab_card"
                }
                totalCostCredits={selectedImageGroup.totalCostCredits}
                downloadingAll={downloadingImageGroup}
                downloadingCurrentWithQr={downloadingImageQr}
                qrDownloadUsage={user?.featureUsage?.qrDownload}
                inviteCode={user?.inviteCode}
                hotspotVariant="invisible"
                onSelect={setSelectedImageGenerationNo}
                onUnavailableSelect={(item) => {
                  setImageFeedbackMessage(
                    item.status === "failed"
                      ? item.errorMessage || "这张候选图生成失败，已退回 credits"
                      : "这张候选图还在生成中",
                  )
                }}
                onDownloadCurrent={downloadSelectedImageVariant}
                onDownloadCurrentWithQr={
                  selectedImageGroup.generationType === "image"
                    ? undefined
                    : () => void downloadSelectedImageVariantWithQr()
                }
                onDownloadAll={() => void downloadImageGroupItems()}
                onDownloadAllWithQr={
                  selectedImageGroup.generationType === "image"
                    ? undefined
                    : () => void downloadImageGroupItemsWithQr()
                }
                onQualityFeedback={setQualityFeedbackGenerationNo}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto p-3 sm:max-w-5xl sm:p-6">
          <DialogHeader>
            <DialogTitle>批次详情</DialogTitle>
          </DialogHeader>
          {selectedBatch ? (
            <BatchResultPanel
              batch={selectedBatch}
              watermarkVersion={user?.watermark.version}
              qrDownloadUsage={user?.featureUsage?.qrDownload}
              inviteCode={user?.inviteCode}
              downloading={downloadingBatch}
              retrying={retryingBatch}
              exporting={exportingBatch}
              onDownloadAll={downloadSelectedBatchItems}
              onDownloadAllWithQr={
                selectedBatch.generationType === "image"
                  ? undefined
                  : downloadSelectedBatchItemsWithQr
              }
              onQrDownloaded={refresh}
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
