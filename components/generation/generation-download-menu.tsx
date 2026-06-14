"use client"

import { ChevronDown, Download, Loader2, QrCode } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type GenerationDownloadMenuMode = "single" | "all"

function getDefaultLabels(mode: GenerationDownloadMenuMode) {
  if (mode === "all") {
    return {
      trigger: "全部下载",
      image: "下载全部图片",
      audioImage: "下载全部音频图片（含二维码）",
    }
  }

  return {
    trigger: "下载",
    image: "仅下载图片",
    audioImage: "下载音频图片（含二维码）",
  }
}

export function GenerationDownloadMenu({
  mode,
  className,
  triggerLabel,
  imageLabel,
  audioImageLabel,
  disabled,
  imageDisabled,
  audioImageDisabled,
  showAudioImage = true,
  loading,
  audioImageLoading,
  align = "end",
  onDownloadImage,
  onDownloadAudioImage,
}: {
  mode: GenerationDownloadMenuMode
  className?: string
  triggerLabel?: string
  imageLabel?: string
  audioImageLabel?: string
  disabled?: boolean
  imageDisabled?: boolean
  audioImageDisabled?: boolean
  showAudioImage?: boolean
  loading?: boolean
  audioImageLoading?: boolean
  align?: "start" | "center" | "end"
  onDownloadImage?: () => void
  onDownloadAudioImage?: () => void
}) {
  const labels = getDefaultLabels(mode)
  const isBusy = Boolean(loading || audioImageLoading)
  const isDisabled =
    disabled ||
    (!onDownloadImage && !(showAudioImage && onDownloadAudioImage)) ||
    isBusy

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("rounded-full sm:rounded-md", className)}
          disabled={isDisabled}
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {isBusy ? "下载中" : triggerLabel ?? labels.trigger}
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        <DropdownMenuItem
          disabled={!onDownloadImage || Boolean(imageDisabled)}
          onClick={() => {
            onDownloadImage?.()
          }}
        >
          <Download className="h-4 w-4" />
          {imageLabel ?? labels.image}
        </DropdownMenuItem>
        {showAudioImage ? (
          <DropdownMenuItem
            disabled={!onDownloadAudioImage || Boolean(audioImageDisabled)}
            onClick={() => {
              onDownloadAudioImage?.()
            }}
          >
            {audioImageLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <QrCode className="h-4 w-4" />
            )}
            {audioImageLabel ?? labels.audioImage}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
