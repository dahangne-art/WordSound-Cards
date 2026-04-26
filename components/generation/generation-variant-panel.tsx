"use client"

import { Download, Loader2, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { GenerationVariantThumb } from "@/components/generation/generation-variant-thumb"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { cn } from "@/lib/utils"

function isSuccessfulVariant(item: GenerationVariantPanelItem) {
  return item.status === "success" && Boolean(item.imageUrl)
}

function isTerminalVariant(item: GenerationVariantPanelItem) {
  return item.status === "success" || item.status === "failed"
}

function getPanelSummary(input: {
  total: number
  successCount: number
  failedCount: number
  processingCount: number
  refundedCredits: number
}) {
  if (input.total <= 0) return ""
  if (input.successCount === input.total) {
    return `已生成 ${input.successCount} 张，可选择下载`
  }
  if (input.failedCount === input.total) {
    return `全部生成失败，已退回 ${input.refundedCredits} credits`
  }
  if (input.failedCount > 0) {
    return `已完成 ${input.successCount} 张，失败 ${input.failedCount} 张，失败部分已退回 credits`
  }
  if (input.successCount > 0) {
    return `已完成 ${input.successCount}/${input.total}，其他候选图继续生成中`
  }
  return `正在生成 ${input.total} 张候选图`
}

export function GenerationVariantPanel({
  items,
  selectedGenerationNo,
  watermarkVersion,
  styleLabel,
  totalCostCredits,
  downloadingAll,
  onSelect,
  onUnavailableSelect,
  onDownloadCurrent,
  onDownloadAll,
  onRegenerate,
  onQualityFeedback,
}: {
  items: GenerationVariantPanelItem[]
  selectedGenerationNo?: string | null
  watermarkVersion?: number | null
  styleLabel?: string
  totalCostCredits?: number | null
  downloadingAll?: boolean
  onSelect: (generationNo: string) => void
  onUnavailableSelect?: (item: GenerationVariantPanelItem) => void
  onDownloadCurrent?: () => void
  onDownloadAll?: () => void
  onRegenerate?: () => void
  onQualityFeedback?: (generationNo: string) => void
}) {
  const sortedItems = [...items].sort((left, right) => {
    const leftIndex = left.variantIndex ?? items.indexOf(left) + 1
    const rightIndex = right.variantIndex ?? items.indexOf(right) + 1
    return leftIndex - rightIndex
  })
  const total = Math.max(
    sortedItems[0]?.variantCount ?? sortedItems.length,
    sortedItems.length,
  )
  const successfulItems = sortedItems.filter(isSuccessfulVariant)
  const failedItems = sortedItems.filter((item) => item.status === "failed")
  const processingItems = sortedItems.filter((item) => !isTerminalVariant(item))
  const selectedItem =
    sortedItems.find(
      (item) => item.generationNo === selectedGenerationNo && isSuccessfulVariant(item),
    ) ??
    successfulItems[0] ??
    null
  const selectedIndex = selectedItem
    ? sortedItems.findIndex((item) => item.generationNo === selectedItem.generationNo) + 1
    : 0
  const refundedCredits = failedItems.reduce((sum, item) => sum + item.cost, 0)
  const totalCost =
    typeof totalCostCredits === "number"
      ? totalCostCredits
      : sortedItems.reduce((sum, item) => sum + item.cost, 0)
  const summary = getPanelSummary({
    total,
    successCount: successfulItems.length,
    failedCount: failedItems.length,
    processingCount: processingItems.length,
    refundedCredits,
  })
  const selectedPreviewUrl = selectedItem
    ? getGenerationAssetUrl(selectedItem.generationNo, "preview", {
        watermarkVersion,
        watermarkEnabled: selectedItem.watermarkEnabled,
      })
    : null
  const isGroupDone = sortedItems.length > 0 && processingItems.length === 0

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <div className="relative aspect-[16/9] bg-secondary">
        {selectedItem ? (
          <>
            <GenerationPreviewImage
              assetUrl={selectedPreviewUrl}
              fallbackSrc={selectedItem.imageUrl}
              alt={`${selectedItem.topic} 第 ${selectedIndex || 1} 张`}
              className="object-contain"
              enablePreview
              sizes="(min-width: 768px) 56rem, 100vw"
            />
            <div className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-xs font-medium shadow-sm">
              第 {selectedIndex || 1}/{total} 张 · {selectedItem.cost} credits
            </div>
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center px-6 text-center">
            <div className="max-w-sm">
              {failedItems.length === total && total > 0 ? (
                <div className="text-sm font-medium text-destructive">
                  全部候选图生成失败
                </div>
              ) : (
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-foreground" />
              )}
              <div className="mt-3 text-sm font-medium text-foreground">
                {summary || "正在生成候选图"}
              </div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">
                {failedItems.length === total && total > 0
                  ? "失败部分已按每张候选图的分摊 credits 自动退回。"
                  : "第一张完成后会立即显示，其他图片会继续生成。"}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">
            {selectedItem?.topic ?? sortedItems[0]?.topic ?? "候选图生成"}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{summary}</span>
            {styleLabel ? <span>· {styleLabel}</span> : null}
            <span>· 共 {totalCost} credits</span>
            {refundedCredits > 0 ? <span>· 已退回 {refundedCredits} credits</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedItem && onDownloadCurrent ? (
            <Button variant="outline" size="sm" onClick={onDownloadCurrent}>
              <Download className="h-4 w-4" />
              下载当前图
            </Button>
          ) : null}
          {onDownloadAll ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onDownloadAll}
              disabled={successfulItems.length <= 0 || Boolean(downloadingAll)}
            >
              {downloadingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              下载全部成功图
            </Button>
          ) : null}
          {selectedItem && onQualityFeedback ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onQualityFeedback(selectedItem.generationNo)}
            >
              <RefreshCw className="h-4 w-4" />
              图片有误
            </Button>
          ) : null}
          {onRegenerate ? (
            <Button size="sm" onClick={onRegenerate}>
              <RefreshCw className="h-4 w-4" />
              {total > 1 ? "重新生成这一组" : "再生成一张"}
            </Button>
          ) : null}
        </div>
      </div>

      {sortedItems.length > 1 ? (
        <div className="border-t border-border bg-background/40 p-3">
          <div
            className={cn(
              "flex gap-2 overflow-x-auto pb-1",
              isGroupDone ? "" : "scroll-smooth",
            )}
          >
            {sortedItems.map((item, index) => (
              <GenerationVariantThumb
                key={item.generationNo}
                item={item}
                index={index}
                active={selectedItem?.generationNo === item.generationNo}
                watermarkVersion={watermarkVersion}
                onSelect={onSelect}
                onUnavailableSelect={onUnavailableSelect}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
