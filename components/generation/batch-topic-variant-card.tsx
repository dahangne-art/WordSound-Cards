"use client"

import { useState } from "react"
import { CheckCircle2, Clock3, ExternalLink, ImageIcon, Loader2, RefreshCw, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { GenerationDownloadMenu } from "@/components/generation/generation-download-menu"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { InteractiveGenerationImage } from "@/components/generation/interactive-generation-image"
import {
  downloadFileFromResponse,
  getQrDownloadUsageLabel,
  toQrDownloadFileName,
} from "@/lib/download-file"
import {
  getAudioCardPageUrl,
  getGenerationAssetUrl,
} from "@/lib/generation-assets"
import { cn } from "@/lib/utils"
import type {
  GenerationBatchTopicGroupPayload,
  GenerationVariantItemPayload,
} from "@/types/generator"
import { normalizeGenerationType } from "@/types/generator"
import type { QrDownloadUsage } from "@/types/user"

function isSuccessful(item: GenerationVariantItemPayload) {
  return item.status === "success" && Boolean(item.imageUrl)
}

function hasReadyAudioCard(item: GenerationVariantItemPayload) {
  return Boolean(item.interactiveMap?.words?.length)
}

function hasOpenQualityFeedback(item: GenerationVariantItemPayload) {
  return item.qualityStatus === "reported" || item.qualityStatus === "followup_pending"
}

function getGroupStatusLabel(status: string) {
  if (status === "success") return "已完成"
  if (status === "partial_success") return "部分完成"
  if (status === "failed") return "无可用图"
  if (status === "processing") return "生成中"
  if (status === "queued") return "排队中"
  return status
}

function getStatusIcon(status: string) {
  if (status === "success") return CheckCircle2
  if (status === "failed") return XCircle
  if (status === "queued") return Clock3
  return Loader2
}

export function BatchTopicVariantCard({
  group,
  resultMode,
  watermarkVersion,
  qrDownloadUsage,
  inviteCode,
  retrying,
  onSelect,
  onQrDownloaded,
  onQualityFeedback,
}: {
  group: GenerationBatchTopicGroupPayload
  resultMode?: "image" | "vocab_card"
  watermarkVersion?: number | null
  qrDownloadUsage?: QrDownloadUsage | null
  inviteCode?: string | null
  retrying?: boolean
  onSelect?: (input: { batchIndex: number; generationNo: string }) => void | Promise<unknown>
  onQrDownloaded?: () => void | Promise<unknown>
  onQualityFeedback?: (generationNo: string) => void
}) {
  const [message, setMessage] = useState<string | null>(null)
  const [downloadingQr, setDownloadingQr] = useState(false)
  const sortedItems = [...group.items].sort(
    (left, right) => left.variantIndex - right.variantIndex,
  )
  const successfulItems = sortedItems.filter(isSuccessful)
  const selectedItem =
    sortedItems.find(
      (item) =>
        item.generationNo === group.selectedGenerationNo && isSuccessful(item),
    ) ??
    successfulItems[0] ??
    null
  const selectedIndex = selectedItem
    ? sortedItems.findIndex((item) => item.generationNo === selectedItem.generationNo) + 1
    : 0
  const refundedCredits = group.refundedCredits
  const StatusIcon = getStatusIcon(group.status)
  const selectedPreviewUrl = selectedItem
    ? getGenerationAssetUrl(selectedItem.generationNo, "preview", {
        watermarkVersion,
        watermarkEnabled: selectedItem.watermarkEnabled,
      })
    : null
  const selectedDownloadUrl = selectedItem
    ? getGenerationAssetUrl(selectedItem.generationNo, "download", {
        watermarkVersion,
        watermarkEnabled: selectedItem.watermarkEnabled,
      })
    : null
  const title = group.title ?? group.topic
  const effectiveResultMode =
    resultMode ??
    group.generationType ??
    sortedItems[0]?.generationType
  const showAudioActions = normalizeGenerationType(effectiveResultMode) === "vocab_card"
  const selectedDownloadQrUrl = selectedItem && showAudioActions
    ? getGenerationAssetUrl(selectedItem.generationNo, "download-qr", {
        watermarkVersion,
        watermarkEnabled: selectedItem.watermarkEnabled,
      })
    : null

  async function handleSelect(item: GenerationVariantItemPayload) {
    if (!isSuccessful(item)) {
      setMessage(
        item.status === "failed"
          ? item.errorMessage || "这张候选图生成失败，已退回 credits"
          : "这张候选图还在生成中，完成后可以选择",
      )
      return
    }

    setMessage(null)
    try {
      await onSelect?.({
        batchIndex: group.batchIndex,
        generationNo: item.generationNo,
      })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "候选图选择保存失败")
    }
  }

  async function handleDownloadQr() {
    if (!selectedItem || !selectedDownloadQrUrl || downloadingQr) return

    setDownloadingQr(true)
    setMessage(null)
    try {
      await downloadFileFromResponse(
        selectedDownloadQrUrl,
        toQrDownloadFileName(selectedItem.downloadFileName || `${title}.png`),
      )
      await onQrDownloaded?.()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "二维码图片下载失败")
    } finally {
      setDownloadingQr(false)
    }
  }

  function handleDownloadImage() {
    if (!selectedItem || !selectedDownloadUrl) return

    const link = document.createElement("a")
    link.href = selectedDownloadUrl
    link.download = selectedItem.downloadFileName || `${title}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-xs tabular-nums text-muted-foreground">
            {String(group.batchIndex).padStart(2, "0")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="break-words text-sm font-medium leading-5">
              {title}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{group.variantCount}x 候选图</span>
              <span>成功 {group.successCount}</span>
              <span>失败 {group.failedCount}</span>
              {selectedIndex > 0 ? <span>已选第 {selectedIndex} 张</span> : null}
            </div>
          </div>
          <Badge variant="outline" className="gap-1 rounded-full px-2 py-1">
            <StatusIcon
              className={cn(
                "h-3.5 w-3.5",
                group.status === "processing" ? "animate-spin" : "",
                group.status === "failed" ? "text-destructive" : "",
              )}
            />
            {getGroupStatusLabel(group.status)}
          </Badge>
        </div>

        <div className="relative aspect-[16/9] overflow-hidden rounded-lg border border-border bg-secondary">
          {selectedItem && selectedPreviewUrl ? (
            <>
              <InteractiveGenerationImage
                assetUrl={selectedPreviewUrl}
                fallbackSrc={selectedItem.imageUrl}
                alt={`${title} 第 ${selectedIndex || 1} 张`}
                interactiveMap={showAudioActions ? selectedItem.interactiveMap : null}
                className="object-contain"
                enablePreview
                sizes="(min-width: 1024px) 28vw, 90vw"
              />
              <div className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-1 text-xs font-medium shadow-sm">
                第 {selectedIndex || 1}/{group.variantCount} 张 · {selectedItem.cost} credits
              </div>
              {onQualityFeedback && !hasOpenQualityFeedback(selectedItem) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="absolute right-2 top-2 rounded-full bg-background/90 shadow-sm backdrop-blur"
                  title="图片有误"
                  aria-label="图片有误"
                  onClick={() => onQualityFeedback(selectedItem.generationNo)}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              ) : null}
            </>
          ) : (
            <div className="grid h-full place-items-center px-4 text-center text-xs text-muted-foreground">
              {group.failedCount === sortedItems.length && sortedItems.length > 0 ? (
                <div>
                  <XCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
                  <div className="font-medium text-destructive">该主题暂无可用图</div>
                  <div className="mt-1">失败候选图已按分摊 credits 退回</div>
                </div>
              ) : group.queuedCount + group.processingCount > 0 ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <ImageIcon className="h-6 w-6" />
              )}
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {sortedItems.map((item) => {
            const active = selectedItem?.generationNo === item.generationNo
            const success = isSuccessful(item)
            return (
              <button
                key={item.generationNo}
                type="button"
                aria-pressed={active}
                onClick={() => void handleSelect(item)}
                className={cn(
                  "w-24 shrink-0 overflow-hidden rounded-[8px] border bg-background text-left transition-colors",
                  active ? "border-foreground shadow-sm" : "border-border",
                  success ? "hover:border-foreground/40" : "opacity-70",
                )}
              >
                <div className="relative aspect-[16/9] bg-secondary">
                  {success ? (
                    <GenerationPreviewImage
                      assetUrl={getGenerationAssetUrl(item.generationNo, "preview", {
                        watermarkVersion,
                        watermarkEnabled: item.watermarkEnabled,
                      })}
                      fallbackSrc={item.imageUrl}
                      alt={`${title} 第 ${item.variantIndex} 张`}
                      className="object-contain"
                      sizes="6rem"
                    />
                  ) : (
                    <div className="grid h-full place-items-center">
                      {item.status === "failed" ? (
                        <XCircle className="h-4 w-4 text-destructive" />
                      ) : (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      )}
                    </div>
                  )}
                </div>
                <div className="px-2 py-1 text-xs">
                  <div className="font-medium">第 {item.variantIndex} 张</div>
                  <div className="truncate text-muted-foreground">
                    {success
                      ? `${item.cost} credits`
                      : item.status === "failed"
                        ? "已退款"
                        : "生成中"}
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {message ? (
          <div className="rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            {message}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            共 {group.totalCostCredits} credits
            {refundedCredits > 0 ? ` · 已退回 ${refundedCredits} credits` : ""}
            {selectedItem && showAudioActions
              ? ` · ${getQrDownloadUsageLabel(qrDownloadUsage)}`
              : ""}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedItem && showAudioActions && hasReadyAudioCard(selectedItem) ? (
              <Button variant="outline" size="sm" asChild>
                <a
                  href={getAudioCardPageUrl(selectedItem.generationNo, inviteCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-4 w-4" />
                  打开音频网站
                </a>
              </Button>
            ) : selectedItem && showAudioActions ? (
              <Button variant="outline" size="sm" disabled>
                <Loader2 className="h-4 w-4 animate-spin" />
                音频网站生成中
              </Button>
            ) : null}
            {selectedDownloadUrl || selectedDownloadQrUrl ? (
              <GenerationDownloadMenu
                mode="single"
                disabled={retrying}
                onDownloadImage={
                  selectedDownloadUrl ? handleDownloadImage : undefined
                }
                onDownloadAudioImage={
                  showAudioActions && selectedDownloadQrUrl
                    ? () => void handleDownloadQr()
                    : undefined
                }
                showAudioImage={showAudioActions}
                audioImageLoading={downloadingQr}
              />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  )
}
