"use client"

import { CheckCircle2, Clock3, Loader2, XCircle } from "lucide-react"

import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { cn } from "@/lib/utils"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"

function getStatusMeta(status: GenerationVariantPanelItem["status"]) {
  if (status === "success") {
    return {
      label: "已完成",
      icon: CheckCircle2,
      className: "text-foreground/70",
    }
  }
  if (status === "failed") {
    return {
      label: "失败已退款",
      icon: XCircle,
      className: "text-destructive",
    }
  }
  if (status === "queued") {
    return {
      label: "排队中",
      icon: Clock3,
      className: "text-muted-foreground",
    }
  }
  return {
    label: "生成中",
    icon: Loader2,
    className: "text-muted-foreground",
  }
}

export function GenerationVariantThumb({
  item,
  index,
  active,
  watermarkVersion,
  onSelect,
  onUnavailableSelect,
}: {
  item: GenerationVariantPanelItem
  index: number
  active?: boolean
  watermarkVersion?: number | null
  onSelect: (generationNo: string) => void
  onUnavailableSelect?: (item: GenerationVariantPanelItem) => void
}) {
  const isSuccess = item.status === "success" && Boolean(item.imageUrl)
  const meta = getStatusMeta(item.status)
  const StatusIcon = meta.icon
  const previewUrl = isSuccess
    ? getGenerationAssetUrl(item.generationNo, "preview", {
        watermarkVersion: item.updatedAt ? Date.parse(item.updatedAt) : watermarkVersion,
        watermarkEnabled: item.watermarkEnabled,
      })
    : null
  const title = item.title ?? item.topic

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        if (isSuccess) {
          onSelect(item.generationNo)
          return
        }
        onUnavailableSelect?.(item)
      }}
      className={cn(
        "w-36 shrink-0 overflow-hidden rounded-[8px] border bg-card text-left transition-colors",
        isSuccess ? "hover:border-foreground/40" : "cursor-not-allowed opacity-75",
        active
          ? "border-foreground shadow-sm"
          : "border-border",
      )}
    >
      <div className="relative aspect-[16/9] bg-secondary">
        {previewUrl ? (
          <GenerationPreviewImage
            assetUrl={previewUrl}
            fallbackSrc={item.imageUrl}
            alt={`${title} 第 ${index + 1} 张`}
            className="object-contain"
            sizes="9rem"
          />
        ) : (
          <div className="grid h-full place-items-center px-2 text-center text-xs text-muted-foreground">
            {item.status === "failed" ? (
              <span className="line-clamp-3">
                {item.errorMessage || "生成失败，已退回 credits"}
              </span>
            ) : (
              <Loader2 className="h-5 w-5 animate-spin" />
            )}
          </div>
        )}
      </div>
      <div className="space-y-1 px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">第 {index + 1} 张</span>
          <span className="tabular-nums text-muted-foreground">
            {isSuccess ? `${item.cost} credits` : item.status === "failed" ? "已退款" : ""}
          </span>
        </div>
        <div className={cn("flex items-center gap-1", meta.className)}>
          <StatusIcon
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              item.status === "processing" ? "animate-spin" : "",
            )}
          />
          <span className="truncate">{meta.label}</span>
        </div>
      </div>
    </button>
  )
}
