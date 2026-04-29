"use client"

import { useEffect, useState, type CSSProperties } from "react"
import Image from "next/image"
import { Search, X } from "lucide-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

type GenerationPreviewImageProps = {
  alt: string
  assetUrl?: string | null
  fallbackSrc?: string | null
  className?: string
  containerClassName?: string
  containerStyle?: CSSProperties
  priority?: boolean
  sizes?: string
  enablePreview?: boolean
}

const PLACEHOLDER_SRC = "/placeholder.svg"

export function GenerationPreviewImage({
  alt,
  assetUrl,
  fallbackSrc,
  className,
  containerClassName,
  containerStyle,
  priority,
  sizes,
  enablePreview = false,
}: GenerationPreviewImageProps) {
  const [src, setSrc] = useState(assetUrl || fallbackSrc || PLACEHOLDER_SRC)

  useEffect(() => {
    setSrc(assetUrl || fallbackSrc || PLACEHOLDER_SRC)
  }, [assetUrl, fallbackSrc])

  const image = (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized
      className={className}
      priority={priority}
      sizes={sizes}
      onError={() => {
        if (fallbackSrc && src !== fallbackSrc) {
          setSrc(fallbackSrc)
          return
        }
        if (src !== PLACEHOLDER_SRC) {
          setSrc(PLACEHOLDER_SRC)
        }
      }}
    />
  )

  if (!enablePreview && (containerClassName || containerStyle)) {
    return (
      <span
        className={cn(
          "relative block h-full w-full overflow-visible",
          containerClassName,
        )}
        style={containerStyle}
      >
        {image}
      </span>
    )
  }

  if (!enablePreview) {
    return image
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group relative block h-full w-full cursor-zoom-in overflow-hidden focus:outline-none",
            containerClassName,
          )}
          style={containerStyle}
          aria-label={`查看${alt}大图`}
          title="点击查看大图"
        >
          {image}
          <span className="pointer-events-none absolute inset-0 flex items-end justify-end bg-gradient-to-t from-black/35 via-transparent to-transparent p-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] text-white">
              <Search className="h-3 w-3" />
              放大
            </span>
          </span>
        </button>
      </DialogTrigger>
      <DialogContent
        className="h-[96dvh] w-[98vw] max-w-none border-none bg-transparent p-0 shadow-none sm:max-w-none"
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{alt}</DialogTitle>
          <DialogDescription>查看生成图片大图预览</DialogDescription>
        </DialogHeader>
        <DialogClose className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-background/90 text-foreground shadow-lg transition hover:bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
          <X className="h-5 w-5" />
          <span className="sr-only">关闭预览</span>
        </DialogClose>
        <div className="relative h-full w-full">
          <Image
            src={src}
            alt={alt}
            fill
            unoptimized
            className="object-contain drop-shadow-2xl"
            sizes="98vw"
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
