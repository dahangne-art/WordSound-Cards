"use client"

import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"

import { LayerDemoVideoCanvas } from "@/components/layer-demo/layer-demo-video-canvas"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type {
  LayerDemoHotspot,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

type LayerDemoTransitionOverlayProps = {
  transition: LayerDemoTransition
  trackSet?: LayerDemoVideoTrackSet
  sourceHotspot: LayerDemoHotspot
  selectedHotspotId: string | null
  onHoverHotspot: (hotspotId: string | null) => void
  onSelectHotspot: (hotspot: LayerDemoHotspot) => void
  onEnded: () => void
  onCancel: () => void
  className?: string
  fit?: "fill" | "contain"
}

export function LayerDemoTransitionOverlay({
  transition,
  trackSet,
  sourceHotspot,
  selectedHotspotId,
  onHoverHotspot,
  onSelectHotspot,
  onEnded,
  onCancel,
  className,
  fit = "fill",
}: LayerDemoTransitionOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const endedRef = useRef(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const [videoStarted, setVideoStarted] = useState(false)
  const hasVideo = Boolean(transition.videoUrl)
  const useFallback = videoFailed || !hasVideo

  useEffect(() => {
    endedRef.current = false
    setVideoFailed(false)
    setVideoStarted(false)
  }, [transition.id])

  function finishOnce() {
    if (endedRef.current) return
    endedRef.current = true
    onEnded()
  }

  useEffect(() => {
    if (useFallback) {
      const timer = window.setTimeout(finishOnce, transition.durationMs || 1200)
      return () => window.clearTimeout(timer)
    }
    const watchdog = window.setTimeout(
      finishOnce,
      Math.max(1500, transition.durationMs || 1200) + 2000,
    )
    return () => window.clearTimeout(watchdog)
  }, [transition.durationMs, transition.id, useFallback])

  const objectFitClass = fit === "contain" ? "object-contain" : "object-fill"

  return (
    <div
      className={cn("absolute inset-0 z-20 overflow-hidden bg-transparent", className)}
    >
      <Button
        type="button"
        size="icon"
        variant="secondary"
        className="absolute right-3 top-3 z-30 h-8 w-8"
        onClick={onCancel}
        aria-label="停止转场"
      >
        <X className="h-4 w-4" />
      </Button>

      {useFallback ? (
        <div className="relative h-full w-full">
          <img
            src={transition.startImageUrl}
            alt=""
            className={cn(
              "absolute inset-0 h-full w-full animate-[flipbookOut_1.2s_ease-in-out_forwards]",
              objectFitClass,
            )}
          />
          <img
            src={transition.endImageUrl}
            alt=""
            className={cn(
              "absolute inset-0 h-full w-full animate-[flipbookIn_1.2s_ease-in-out_forwards]",
              objectFitClass,
            )}
          />
        </div>
      ) : (
        <div className="relative h-full w-full">
          <img
            src={transition.startImageUrl}
            alt=""
            className={cn("absolute inset-0 h-full w-full", objectFitClass)}
          />
          <video
            ref={videoRef}
            src={transition.videoUrl ?? ""}
            poster={transition.posterUrl || transition.startImageUrl}
            muted
            playsInline
            autoPlay
            className={cn(
              "absolute inset-0 h-full w-full transition-opacity duration-100",
              objectFitClass,
              videoStarted ? "opacity-100" : "opacity-0",
            )}
            onPlaying={() => setVideoStarted(true)}
            onLoadedData={() => setVideoStarted(true)}
            onEnded={finishOnce}
            onError={() => setVideoFailed(true)}
          />
        </div>
      )}

      {trackSet ? (
        <LayerDemoVideoCanvas
          videoRef={videoRef}
          transition={transition}
          trackSet={trackSet}
          sourceHotspot={sourceHotspot}
          selectedHotspotId={selectedHotspotId}
          onHoverHotspot={onHoverHotspot}
          onSelectHotspot={onSelectHotspot}
        />
      ) : null}

    </div>
  )
}
