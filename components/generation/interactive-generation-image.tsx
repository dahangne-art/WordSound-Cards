"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react"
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
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type {
  GenerationInteractiveDisplayMapPayload,
  GenerationInteractiveDisplayWordPayload,
  GenerationInteractiveMapPayload,
  GenerationInteractiveWordPayload,
  NormalizedBox,
} from "@/types/generator"

export type InteractiveDisplayWordPayload =
  | GenerationInteractiveWordPayload
  | GenerationInteractiveDisplayWordPayload

type InteractiveDisplayMapPayload =
  | GenerationInteractiveMapPayload
  | GenerationInteractiveDisplayMapPayload

type InteractiveGenerationImageProps = {
  alt: string
  assetUrl?: string | null
  fallbackSrc?: string | null
  interactiveMap?: InteractiveDisplayMapPayload | null
  className?: string
  containerClassName?: string
  containerStyle?: CSSProperties
  priority?: boolean
  sizes?: string
  enablePreview?: boolean
  hotspotVariant?: "subtle" | "invisible"
  activeWordKey?: string | null
  onWordClick?: (word: InteractiveDisplayWordPayload) => void
}

const PLACEHOLDER_SRC = "/placeholder.svg"

function boxStyle(box: NormalizedBox) {
  return {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  }
}

function boxArea(box: NormalizedBox) {
  return box.w * box.h
}

export function getInteractiveWordKey(item: InteractiveDisplayWordPayload) {
  return `${item.expectedEn}-${item.ocrIds.join("-")}`
}

export function getInteractiveWordAudioLabel(
  item: InteractiveDisplayWordPayload,
) {
  const word = item.status === 2 ? item.correctedEn : item.expectedEn
  return item.zh ? `${word}，${item.zh}` : word
}

export function getInteractiveWordAudioUrl(
  item: InteractiveDisplayWordPayload,
) {
  const word = item.status === 2 ? item.correctedEn : item.expectedEn
  if (item.audioUrl.startsWith("/api/pronunciation")) {
    return item.audioUrl
  }
  return `/api/pronunciation?word=${encodeURIComponent(word)}&type=us`
}

export function InteractiveGenerationImage({
  alt,
  assetUrl,
  fallbackSrc,
  interactiveMap,
  className,
  containerClassName,
  containerStyle,
  priority,
  sizes,
  enablePreview = false,
  hotspotVariant = "subtle",
  activeWordKey,
  onWordClick,
}: InteractiveGenerationImageProps) {
  const [src, setSrc] = useState(assetUrl || fallbackSrc || PLACEHOLDER_SRC)
  const [activeWord, setActiveWord] = useState<string | null>(null)
  const [playMessage, setPlayMessage] = useState("")
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const resolvedActiveWordKey =
    typeof activeWordKey === "undefined" ? activeWord : activeWordKey

  useEffect(() => {
    setSrc(assetUrl || fallbackSrc || PLACEHOLDER_SRC)
  }, [assetUrl, fallbackSrc])

  useEffect(() => {
    return () => {
      if (activeTimerRef.current) {
        clearTimeout(activeTimerRef.current)
      }
      audioRef.current?.pause()
    }
  }, [])

  const words = useMemo(() => {
    if (
      !interactiveMap ||
      interactiveMap.imageWidth <= 0 ||
      interactiveMap.imageHeight <= 0 ||
      interactiveMap.words.length <= 0
    ) {
      return []
    }

    return [...interactiveMap.words].sort(
      (left, right) => boxArea(right.hotspotBox) - boxArea(left.hotspotBox),
    )
  }, [interactiveMap])

  if (!interactiveMap || words.length <= 0) {
    return (
      <GenerationPreviewImage
        assetUrl={assetUrl}
        fallbackSrc={fallbackSrc}
        alt={alt}
        className={className}
        containerClassName={containerClassName}
        containerStyle={containerStyle}
        priority={priority}
        sizes={sizes}
        enablePreview={enablePreview}
      />
    )
  }

  const imageWidth = interactiveMap.imageWidth
  const imageHeight = interactiveMap.imageHeight

  function handleImageError() {
    if (fallbackSrc && src !== fallbackSrc) {
      setSrc(fallbackSrc)
      return
    }
    if (src !== PLACEHOLDER_SRC) {
      setSrc(PLACEHOLDER_SRC)
    }
  }

  function playWord(item: InteractiveDisplayWordPayload) {
    const audio = audioRef.current ?? new Audio()
    audioRef.current = audio
    audio.pause()
    audio.currentTime = 0
    audio.src = getInteractiveWordAudioUrl(item)

    const label = getInteractiveWordAudioLabel(item)
    setActiveWord(getInteractiveWordKey(item))
    setPlayMessage(`正在播放 ${label}`)
    if (activeTimerRef.current) {
      clearTimeout(activeTimerRef.current)
    }
    activeTimerRef.current = setTimeout(() => {
      setActiveWord(null)
    }, 1200)

    void audio.play().catch(() => {
      setPlayMessage(`${label} 发音加载失败`)
    })
  }

  const imageNode = (
    <span
      className={cn(
        "relative inline-block max-h-full max-w-full align-middle",
        containerClassName,
      )}
      style={containerStyle}
    >
      <img
        src={src}
        alt={alt}
        width={imageWidth}
        height={imageHeight}
        className={cn("block max-h-full max-w-full object-contain", className)}
        loading={priority ? "eager" : "lazy"}
        sizes={sizes}
        onError={handleImageError}
      />
      <span className="absolute inset-0">
        {words.map((item) => {
          const label = getInteractiveWordAudioLabel(item)
          const wordKey = getInteractiveWordKey(item)
          const isActive = resolvedActiveWordKey === wordKey
          return (
            <button
              key={wordKey}
              type="button"
              aria-label={`播放 ${label} 的发音`}
              title={`播放 ${label}`}
              onClick={(event) => {
                event.stopPropagation()
                if (onWordClick) {
                  onWordClick(item)
                  return
                }
                playWord(item)
              }}
              className={cn(
                "absolute border border-transparent bg-transparent transition",
                hotspotVariant === "invisible"
                  ? "cursor-pointer rounded-[2px] focus-visible:outline-none"
                  : "rounded-md bg-primary/0 hover:border-primary/50 hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                isActive
                  ? hotspotVariant === "invisible"
                    ? ""
                    : "border-primary/60 bg-primary/15"
                  : "",
              )}
              style={boxStyle(item.hotspotBox)}
            />
          )
        })}
      </span>
      <span className="sr-only" aria-live="polite">
        {playMessage}
      </span>
    </span>
  )

  return (
    <div className="relative grid h-full w-full place-items-center overflow-hidden">
      {enablePreview ? (
        <Dialog>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-2 top-2 z-20 h-8 w-8 rounded-full bg-background/90 shadow-sm"
              aria-label={`查看${alt}大图`}
              title="放大预览"
            >
              <Search className="h-4 w-4" />
            </Button>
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
            <div className="grid h-full w-full place-items-center">
              <img
                src={src}
                alt={alt}
                className="block max-h-full max-w-full object-contain drop-shadow-2xl"
                onError={handleImageError}
              />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
      {imageNode}
    </div>
  )
}
