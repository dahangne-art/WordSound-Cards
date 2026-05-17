"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { pickTrackObjectAtPoint } from "@/components/layer-demo/layer-demo-hit-test"
import type {
  LayerDemoHotspot,
  LayerDemoTransition,
  LayerDemoVideoObjectTrack,
  LayerDemoVideoTrackFrame,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

type LayerDemoVideoCanvasProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>
  transition: LayerDemoTransition
  trackSet?: LayerDemoVideoTrackSet
  sourceHotspot: LayerDemoHotspot
  selectedHotspotId: string | null
  onHoverHotspot: (hotspotId: string | null) => void
  onSelectHotspot: (hotspot: LayerDemoHotspot) => void
}

function nearestFrame(object: LayerDemoVideoObjectTrack, ratio: number) {
  if (!object.frames.length) return null
  let best: LayerDemoVideoTrackFrame | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const frame of object.frames) {
    const distance = Math.abs(frame.t - ratio)
    if (distance < bestDistance) {
      best = frame
      bestDistance = distance
    }
  }
  return best
}

function eventToPoint(
  event: React.MouseEvent<HTMLCanvasElement> | React.PointerEvent<HTMLCanvasElement>,
) {
  const rect = event.currentTarget.getBoundingClientRect()
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
  }
}

export function LayerDemoVideoCanvas({
  videoRef,
  transition,
  trackSet,
  sourceHotspot,
  selectedHotspotId,
  onHoverHotspot,
  onSelectHotspot,
}: LayerDemoVideoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [frameByObject, setFrameByObject] = useState(
    () => new Map<string, LayerDemoVideoTrackFrame>(),
  )

  const objects = useMemo(() => trackSet?.objects ?? [], [trackSet?.objects])

  useEffect(() => {
    let raf = 0
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")

    function draw() {
      if (!canvas || !context) return
      const rect = canvas.getBoundingClientRect()
      const width = Math.max(1, Math.floor(rect.width * window.devicePixelRatio))
      const height = Math.max(1, Math.floor(rect.height * window.devicePixelRatio))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      context.clearRect(0, 0, width, height)

      const video = videoRef.current
      const duration =
        video && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : Math.max(1, transition.durationMs / 1000)
      const currentTime = video?.currentTime ?? 0
      const ratio = Math.max(0, Math.min(1, currentTime / duration))
      const nextFrameByObject = new Map<string, LayerDemoVideoTrackFrame>()

      for (const object of objects) {
        const frame = nearestFrame(object, ratio)
        if (!frame?.visible) continue
        nextFrameByObject.set(object.hotspotId, frame)
        const active = selectedHotspotId === object.hotspotId
        context.save()
        context.lineWidth = active ? 4 : 3
        context.strokeStyle = active ? "rgba(234,88,12,0.98)" : "rgba(249,115,22,0.86)"
        context.fillStyle = active ? "rgba(234,88,12,0.17)" : "rgba(249,115,22,0.12)"
        context.shadowColor = "rgba(234,88,12,0.35)"
        context.shadowBlur = 10
        if (frame.contour?.length) {
          context.beginPath()
          frame.contour.forEach((point, index) => {
            const x = point.x * width
            const y = point.y * height
            if (index === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          })
          context.closePath()
          context.fill()
          context.stroke()
        } else {
          context.fillRect(
            frame.bbox.x * width,
            frame.bbox.y * height,
            frame.bbox.w * width,
            frame.bbox.h * height,
          )
          context.strokeRect(
            frame.bbox.x * width,
            frame.bbox.y * height,
            frame.bbox.w * width,
            frame.bbox.h * height,
          )
        }
        context.restore()
      }

      setFrameByObject(nextFrameByObject)
      raf = window.requestAnimationFrame(draw)
    }

    draw()
    return () => window.cancelAnimationFrame(raf)
  }, [objects, selectedHotspotId, transition.durationMs, videoRef])

  function pickObject(
    event: React.MouseEvent<HTMLCanvasElement> | React.PointerEvent<HTMLCanvasElement>,
  ) {
    if (!objects.length) return null
    return pickTrackObjectAtPoint({
      point: eventToPoint(event),
      objects,
      frameByObject,
      selectedHotspotId,
    })
  }

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full cursor-pointer"
      onPointerMove={(event) =>
        onHoverHotspot(pickObject(event)?.hotspotId ?? null)
      }
      onPointerLeave={() => onHoverHotspot(null)}
      onClick={(event) => {
        const object = pickObject(event)
        if (object?.hotspotId === sourceHotspot.id) {
          onSelectHotspot(sourceHotspot)
        }
      }}
    />
  )
}
