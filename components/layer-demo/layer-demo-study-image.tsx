"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Loader2, Volume2 } from "lucide-react"

import {
  getLayerDemoCompactHotspotLabel,
  getLayerDemoHotspotBoxPercent,
  getLayerDemoHotspotDisplay,
  isLayerDemoHotspotDrillBusy,
  type LayerDemoStudyAnnotationMode,
  type LayerDemoStudyLabelDensity,
} from "@/components/layer-demo/layer-demo-study-utils"
import { cn } from "@/lib/utils"
import type { LayerDemoHotspot, LayerDemoNode } from "@/types/layer-demo"

type LayerDemoStudyImageProps = {
  node: LayerDemoNode
  activeHotspotId?: string | null
  activeDrillHotspotId?: string | null
  annotationMode: LayerDemoStudyAnnotationMode
  labelDensity?: LayerDemoStudyLabelDensity
  onHotspotClick: (hotspot: LayerDemoHotspot) => void
  onLabelClick: (hotspot: LayerDemoHotspot) => void
}

type StudyLabelPlacement = {
  left: number
  top: number
}

type StageSize = {
  width: number
  height: number
}

type LabelPlacementOptions = {
  minDx: number
  minDy: number
  edgeLeft: number
  edgeRight: number
  edgeTop: number
  edgeBottom: number
}

const LABEL_PLACEMENT_OPTIONS: Record<
  LayerDemoStudyLabelDensity,
  LabelPlacementOptions
> = {
  desktop: {
    minDx: 17,
    minDy: 8,
    edgeLeft: 7,
    edgeRight: 93,
    edgeTop: 5,
    edgeBottom: 94,
  },
  mobile: {
    minDx: 21,
    minDy: 10,
    edgeLeft: 15,
    edgeRight: 85,
    edgeTop: 8,
    edgeBottom: 90,
  },
  "mobile-rotated": {
    minDx: 19,
    minDy: 9,
    edgeLeft: 9,
    edgeRight: 91,
    edgeTop: 7,
    edgeBottom: 92,
  },
}

function labelCollisionScore(
  candidate: StudyLabelPlacement,
  existing: StudyLabelPlacement[],
  options: LabelPlacementOptions,
) {
  let score = 0
  for (const placed of existing) {
    const dx = Math.abs(candidate.left - placed.left)
    const dy = Math.abs(candidate.top - placed.top)
    if (dx < options.minDx && dy < options.minDy) {
      score += (options.minDx - dx) * (options.minDy - dy)
    }
  }
  if (candidate.left < options.edgeLeft || candidate.left > options.edgeRight) {
    score += 80
  }
  if (candidate.top < options.edgeTop || candidate.top > options.edgeBottom) {
    score += 80
  }
  return score
}

function clampLabelPlacement(
  value: StudyLabelPlacement,
  options: LabelPlacementOptions,
) {
  return {
    left: Math.max(options.edgeLeft, Math.min(options.edgeRight, value.left)),
    top: Math.max(options.edgeTop, Math.min(options.edgeBottom, value.top)),
  }
}

function computeStudyLabelPlacements(
  node: LayerDemoNode,
  density: LayerDemoStudyLabelDensity,
) {
  const options = LABEL_PLACEMENT_OPTIONS[density]
  const placements = new Map<string, StudyLabelPlacement>()
  const existing: StudyLabelPlacement[] = []
  const sorted = [...node.hotspots].sort((a, b) => {
    const aBox = getLayerDemoHotspotBoxPercent(a, node)
    const bBox = getLayerDemoHotspotBoxPercent(b, node)
    return bBox.width * bBox.height - aBox.width * aBox.height
  })

  for (const hotspot of sorted) {
    const box = getLayerDemoHotspotBoxPercent(hotspot, node)
    const candidates = [
      { left: box.centerX, top: box.top - 2 },
      { left: box.centerX, top: box.centerY },
      { left: box.centerX, top: box.top + box.height + 4 },
      { left: box.left - 4, top: box.centerY },
      { left: box.left + box.width + 4, top: box.centerY },
      { left: box.centerX + 8, top: box.top - 5 },
      { left: box.centerX - 8, top: box.top - 5 },
    ].map((candidate) => clampLabelPlacement(candidate, options))
    const best = candidates.sort(
      (a, b) =>
        labelCollisionScore(a, existing, options) -
        labelCollisionScore(b, existing, options),
    )[0]
    placements.set(hotspot.id, best)
    existing.push(best)
  }

  return placements
}

function containMediaSize(stageSize: StageSize, imageAspectRatio: number) {
  if (
    stageSize.width <= 0 ||
    stageSize.height <= 0 ||
    imageAspectRatio <= 0 ||
    !Number.isFinite(imageAspectRatio)
  ) {
    return null
  }

  const stageAspectRatio = stageSize.width / stageSize.height
  if (stageAspectRatio > imageAspectRatio) {
    const height = stageSize.height
    return { width: height * imageAspectRatio, height }
  }

  const width = stageSize.width
  return { width, height: width / imageAspectRatio }
}

function rotationScaleForStage(
  rotation: number,
  stageSize: StageSize,
  mediaSize: { width: number; height: number } | null,
) {
  if (!mediaSize || rotation % 180 === 0) return 1
  if (stageSize.width <= 0 || stageSize.height <= 0) return 1

  const rotatedWidth = mediaSize.height
  const rotatedHeight = mediaSize.width
  const scale = Math.min(
    stageSize.width / rotatedWidth,
    stageSize.height / rotatedHeight,
  )

  if (!Number.isFinite(scale) || scale <= 0) return 1
  return Number(Math.max(0.45, Math.min(1.8, scale)).toFixed(3))
}

export function LayerDemoStudyImage({
  node,
  activeHotspotId,
  activeDrillHotspotId,
  annotationMode,
  labelDensity = "desktop",
  onHotspotClick,
  onLabelClick,
}: LayerDemoStudyImageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const imageAspectRatio =
    node.imageWidth > 0 && node.imageHeight > 0
      ? node.imageWidth / node.imageHeight
      : 4 / 3
  const mediaAspectRatio =
    node.imageWidth > 0 && node.imageHeight > 0
      ? `${node.imageWidth} / ${node.imageHeight}`
      : "4 / 3"
  const [zoomed, setZoomed] = useState(false)
  const [stageSize, setStageSize] = useState<StageSize>({ width: 0, height: 0 })
  const [loopVideoFailed, setLoopVideoFailed] = useState(false)
  const labelPlacements = useMemo(
    () => computeStudyLabelPlacements(node, labelDensity),
    [labelDensity, node],
  )
  const mediaSize = useMemo(
    () => containMediaSize(stageSize, imageAspectRatio),
    [imageAspectRatio, stageSize],
  )
  const mediaRotation = 0
  const rotationScale = rotationScaleForStage(mediaRotation, stageSize, mediaSize)
  const zoomScale = zoomed ? 1.55 : 1
  const mediaTransform = `translate(-50%, -50%) rotate(${mediaRotation}deg) scale(${
    rotationScale * zoomScale
  })`
  const showLoopVideo = Boolean(node.loopVideoUrl && !loopVideoFailed)
  const showVisibleLabels = annotationMode !== "off"

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const stageElement = stage

    function measure() {
      setStageSize({
        width: stageElement.clientWidth,
        height: stageElement.clientHeight,
      })
    }

    measure()
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(stageElement)
    window.addEventListener("orientationchange", measure)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("orientationchange", measure)
    }
  }, [])

  useEffect(() => {
    setZoomed(false)
    setLoopVideoFailed(false)
  }, [node.id, node.loopVideoUrl])

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#e7f3f8]">
      <div
        ref={stageRef}
        className="relative min-h-0 flex-1 overflow-hidden bg-[#e7f3f8]"
      >
        <div
          data-layer-demo-media-frame="true"
          className="absolute left-1/2 overflow-visible transition-transform duration-300 ease-out will-change-transform"
          style={{
            top: "50%",
            width:
              mediaSize?.width ??
              `min(100%, calc(100vh * ${imageAspectRatio}))`,
            height: mediaSize?.height,
            aspectRatio: mediaSize ? undefined : mediaAspectRatio,
            transform: mediaTransform,
            transformOrigin: "center center",
          }}
        >
          <div
            className="relative h-full w-full overflow-hidden"
            onDoubleClick={(event) => {
              event.preventDefault()
              setZoomed((value) => !value)
            }}
          >
            {showLoopVideo ? (
              <video
                key={node.loopVideoUrl}
                src={node.loopVideoUrl}
                poster={node.imageUrl}
                muted
                playsInline
                autoPlay
                loop
                className="absolute inset-0 h-full w-full object-contain"
                onError={() => setLoopVideoFailed(true)}
              />
            ) : null}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={node.imageUrl}
              alt={node.title || node.userPrompt}
              className={cn(
                "absolute inset-0 h-full w-full object-contain",
                showLoopVideo ? "opacity-0" : "",
              )}
            />

            <div className="absolute inset-0">
              {node.hotspots.map((hotspot) => {
                const box = getLayerDemoHotspotBoxPercent(hotspot, node)
                const display = getLayerDemoHotspotDisplay(hotspot)
                const compactLabel = getLayerDemoCompactHotspotLabel({
                  label: display.enName,
                  density: labelDensity,
                })
                const active = activeHotspotId === hotspot.id
                const busy =
                  activeDrillHotspotId === hotspot.id ||
                  isLayerDemoHotspotDrillBusy(hotspot)
                const placement = labelPlacements.get(hotspot.id) ?? {
                  left: box.centerX,
                  top: Math.max(4, Math.min(92, box.top)),
                }

                return (
                  <div key={hotspot.id}>
                    <button
                      type="button"
                      aria-label={
                        annotationMode === "detail"
                          ? `查看 ${display.enName} 的单词详解`
                          : `进入 ${display.enName} 的细节页`
                      }
                      className="absolute z-0 min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a] focus-visible:ring-offset-2"
                      style={{
                        left: `${box.centerX}%`,
                        top: `${box.centerY}%`,
                        width: `${Math.max(11, box.width)}%`,
                        height: `${Math.max(9, box.height)}%`,
                      }}
                      onClick={(event) => {
                        event.stopPropagation()
                        onHotspotClick(hotspot)
                      }}
                    >
                      <span className="sr-only">{display.enName}</span>
                    </button>

                    {showVisibleLabels ? (
                      <button
                        type="button"
                        className={cn(
                          "absolute z-20 inline-flex max-w-[8.75rem] -translate-x-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold leading-none shadow-[0_10px_28px_-18px_rgba(15,23,42,0.55)] backdrop-blur transition md:max-w-[10rem] md:text-xs",
                          labelDensity === "mobile"
                            ? "max-w-[6rem] gap-1 px-2 py-1 text-[10px]"
                            : "",
                          labelDensity === "mobile-rotated"
                            ? "max-w-[7rem] gap-1 px-2 py-1 text-[10px]"
                            : "",
                          annotationMode === "detail"
                            ? "rounded-2xl py-1.5 leading-tight md:py-2"
                            : "",
                          active
                            ? "scale-[1.04] border-[#0f172a] bg-[#0f172a] text-white"
                            : "border-white/80 bg-white/92 text-[#17202a]",
                          busy ? "opacity-75" : "hover:scale-[1.04]",
                        )}
                        style={{
                          left: `${placement.left}%`,
                          top: `${placement.top}%`,
                        }}
                        onClick={(event) => {
                          event.stopPropagation()
                          onLabelClick(hotspot)
                        }}
                      >
                        {busy ? (
                          <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                        ) : (
                          <Volume2 className="h-3 w-3 shrink-0" />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate">{compactLabel}</span>
                          {annotationMode === "detail" && display.zhName ? (
                            <span
                              className={cn(
                                "mt-1 block truncate text-[10px] font-medium",
                                active ? "text-white/78" : "text-[#60717b]",
                              )}
                            >
                              {display.zhName}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>

          {!node.hotspots.length ? (
            <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 text-center text-xs leading-5 text-[#60717b] shadow-sm backdrop-blur">
              这页还没有可学习的单词标签。
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
