"use client"

import { useState } from "react"
import { CheckCircle2, Clock3, ImageIcon, Loader2, RefreshCw, RotateCw, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { GenerationDownloadMenu } from "@/components/generation/generation-download-menu"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import {
  downloadFileFromResponse,
  getQrDownloadUsageLabel,
  toQrDownloadFileName,
} from "@/lib/download-file"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { cn } from "@/lib/utils"
import { getImageProviderLabel } from "@/lib/packages"
import { normalizeGenerationType, type GenerationBatchItemPayload } from "@/types/generator"
import type { QrDownloadUsage } from "@/types/user"

function getStatusMeta(status: string) {
  if (status === "success") {
    return {
      label: "已完成",
      icon: CheckCircle2,
      badgeClassName: "border-border bg-background text-foreground",
    }
  }
  if (status === "processing") {
    return {
      label: "生成中",
      icon: Loader2,
      badgeClassName: "border-border bg-background text-foreground",
    }
  }
  if (status === "queued") {
    return {
      label: "排队中",
      icon: Clock3,
      badgeClassName: "border-border bg-secondary text-muted-foreground",
    }
  }
  return {
    label: "生成失败",
    icon: XCircle,
    badgeClassName: "border-destructive/30 bg-destructive/10 text-destructive",
  }
}

export function BatchGenerationCard({
  item,
  watermarkVersion,
  qrDownloadUsage,
  retrying,
  onRetryFailed,
  onQrDownloaded,
  onQualityFeedback,
}: {
  item: GenerationBatchItemPayload
  watermarkVersion?: number | null
  qrDownloadUsage?: QrDownloadUsage | null
  retrying?: boolean
  onRetryFailed?: () => void | Promise<unknown>
  onQrDownloaded?: () => void | Promise<unknown>
  onQualityFeedback?: (generationNo: string) => void
}) {
  const [message, setMessage] = useState<string | null>(null)
  const [downloadingQr, setDownloadingQr] = useState(false)
  const isVocabCard = normalizeGenerationType(item.generationType) === "vocab_card"
  const status = getStatusMeta(item.status)
  const StatusIcon = status.icon
  const proxiedPreviewUrl =
    item.status === "success" && item.generationNo
      ? getGenerationAssetUrl(item.generationNo, "preview", {
          watermarkVersion,
          watermarkEnabled: item.watermarkEnabled,
        })
      : null
  const previewUrl =
    item.status === "success" && item.imageUrl && !item.watermarkEnabled
      ? item.imageUrl
      : proxiedPreviewUrl
  const fallbackPreviewUrl =
    previewUrl === item.imageUrl ? proxiedPreviewUrl : item.imageUrl
  const downloadUrl =
    item.status === "success" && item.generationNo
      ? getGenerationAssetUrl(item.generationNo, "download", {
          watermarkVersion,
          watermarkEnabled: item.watermarkEnabled,
        })
      : null
  const downloadQrUrl =
    isVocabCard && item.status === "success" && item.generationNo
      ? getGenerationAssetUrl(item.generationNo, "download-qr", {
          watermarkVersion,
          watermarkEnabled: item.watermarkEnabled,
        })
      : null
  const qualityFeedbackLabel =
    item.qualityStatus === "followup_pending"
      ? "已记录"
      : item.qualityStatus === "reported"
        ? "已反馈"
        : null
  const title = item.title ?? item.topic

  async function handleRetry() {
    if (retrying) return

    try {
      await onRetryFailed?.()
    } catch (error) {
      console.error("[batch-generation-card] retry failed:", error)
    }
  }

  async function handleDownloadQr() {
    if (!downloadQrUrl || downloadingQr) return

    setDownloadingQr(true)
    setMessage(null)
    try {
      await downloadFileFromResponse(
        downloadQrUrl,
        toQrDownloadFileName(item.downloadFileName || `${title}.png`),
      )
      await onQrDownloaded?.()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "二维码图片下载失败")
    } finally {
      setDownloadingQr(false)
    }
  }

  function handleDownloadImage() {
    if (!downloadUrl) return

    const link = document.createElement("a")
    link.href = downloadUrl
    link.download = item.downloadFileName || `${title}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="relative h-52 bg-secondary">
        {previewUrl ? (
          <GenerationPreviewImage
            assetUrl={previewUrl}
            fallbackSrc={fallbackPreviewUrl}
            alt={title}
            className="object-contain"
            enablePreview
            sizes="(min-width: 768px) 30vw, 90vw"
          />
        ) : (
          <div className="grid h-full place-items-center">
            {item.status === "processing" ? (
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            ) : item.status === "failed" ? (
              <XCircle className="h-6 w-6 text-destructive" />
            ) : (
              <ImageIcon className="h-6 w-6 text-muted-foreground" />
            )}
          </div>
        )}
        {item.status === "success" &&
        item.generationNo &&
        onQualityFeedback &&
        !qualityFeedbackLabel ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="absolute right-3 top-3 rounded-full bg-background/90 shadow-sm backdrop-blur"
            title="图片有误"
            aria-label="图片有误"
            onClick={() => onQualityFeedback(item.generationNo)}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        ) : null}
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-xs tabular-nums text-muted-foreground">
            {String(item.batchIndex).padStart(2, "0")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="break-words text-sm font-medium leading-5">
              {title}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {getImageProviderLabel(item.provider)} · {item.style}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Badge
            variant="outline"
            className={cn("gap-1 rounded-full px-2 py-1", status.badgeClassName)}
          >
            <StatusIcon
              className={cn(
                "h-3.5 w-3.5",
                item.status === "processing" ? "animate-spin" : "",
              )}
            />
            {status.label}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {item.status === "failed"
              ? `已退回 ${item.cost} credits`
              : item.status === "queued"
                ? "等待前面的图片"
                : item.status === "processing"
                  ? "通常 40-120 秒"
                  : `${item.cost} credits`}
          </span>
        </div>

        {item.status === "failed" ? (
          <p className="min-h-5 break-words text-xs leading-5 text-destructive">
            {item.errorMessage || "生成失败，请稍后重试"}
          </p>
        ) : null}

        {downloadQrUrl && isVocabCard ? (
          <p className="text-xs text-muted-foreground">
            {getQrDownloadUsageLabel(qrDownloadUsage)}
          </p>
        ) : null}

        {message ? (
          <p className="rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            {message}
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          {downloadUrl || downloadQrUrl ? (
            <GenerationDownloadMenu
              mode="single"
              className="flex-1"
              onDownloadImage={downloadUrl ? handleDownloadImage : undefined}
              onDownloadAudioImage={
                downloadQrUrl && isVocabCard ? () => void handleDownloadQr() : undefined
              }
              showAudioImage={isVocabCard}
              audioImageLoading={downloadingQr}
            />
          ) : null}
          {item.status === "failed" ? (
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              disabled={!onRetryFailed || retrying}
              onClick={() => void handleRetry()}
            >
              <RotateCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
              {retrying ? "提交中" : "重试失败项"}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  )
}
