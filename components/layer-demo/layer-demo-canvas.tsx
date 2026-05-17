"use client"

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  EyeOff,
  ListChecks,
  Loader2,
  MessageSquareText,
  MousePointerClick,
  Tags,
  Volume2,
  X,
} from "lucide-react"

import { pickHotspotAtPoint } from "@/components/layer-demo/layer-demo-hit-test"
import { pickTrackObjectAtPoint } from "@/components/layer-demo/layer-demo-hit-test"
import { LayerDemoTransitionOverlay } from "@/components/layer-demo/layer-demo-transition-overlay"
import {
  playOpenFlipbookAudio,
  preloadOpenFlipbookAudio,
} from "@/components/openflipbook/openflipbook-audio"
import { cn } from "@/lib/utils"
import type {
  LayerDemoHotspot,
  LayerDemoLoopTrackSet,
  LayerDemoPage,
  LayerDemoTransition,
  LayerDemoVideoTrackFrame,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

type LayerDemoCanvasProps = {
  page: LayerDemoPage | null
  selectedHotspotId: string | null
  motionEnabled?: boolean
  clickMode?: "select" | "drill"
  interactionStyle?: "mask" | "clean"
  interactionLayout?: "floating-panel" | "event-only"
  mobileSheetVisible?: boolean
  mobileSheetHeight?: number
  doubleClickToDrill?: boolean
  activeDrillHotspotId?: string | null
  globalInteractionLocked?: boolean
  activeTransition?: LayerDemoTransition | null
  activeTransitionHotspot?: LayerDemoHotspot | null
  activeTrackSet?: LayerDemoVideoTrackSet | null
  hoveredHotspotId?: string | null
  onSelectHotspot: (hotspot: LayerDemoHotspot) => void
  onHoverHotspot?: (hotspotId: string | null) => void
  onDrillHotspot?: (hotspot: LayerDemoHotspot) => void
  onOpenMobileSheet?: (hotspot: LayerDemoHotspot) => void
  onCanvasBackgroundClick?: () => void
  onTransitionEnded?: () => void
  onTransitionCancel?: () => void
}

type AnnotationMode = "off" | "labels" | "detail"

type CanvasSize = {
  width: number
  height: number
}

type PixelRect = {
  left: number
  top: number
  width: number
  height: number
}

type Point = {
  x: number
  y: number
}

type ObjectPixelRect = PixelRect & {
  hotspotId: string
}

type InlineLabelPointerSide = "left" | "right" | "top" | "bottom"

type InlineLabelPlacement = PixelRect & {
  anchorX: number
  anchorY: number
  pointerX: number
  pointerY: number
  pointerSide: InlineLabelPointerSide
}

type VisualHotspotFrame = {
  bbox: LayerDemoHotspot["bbox"]
  contour?: Array<{ x: number; y: number }>
  score?: number
  trackingPrecision?: "high" | "medium" | "low"
}

const ANNOTATION_MODE_OPTIONS: Array<{
  mode: AnnotationMode
  label: string
  title: string
}> = [
  { mode: "off", label: "隐藏", title: "隐藏图片标注" },
  { mode: "labels", label: "标签", title: "在图片内显示单词标签" },
  { mode: "detail", label: "详解", title: "鼠标悬浮显示单词详解" },
]

function boxStyle(hotspot: LayerDemoHotspot, visualFrame?: VisualHotspotFrame) {
  const box = visualFrame?.bbox ?? hotspot.bbox
  return {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  }
}

function hotspotDisplay(hotspot: LayerDemoHotspot) {
  const overlay = hotspot.learningOverlay
  const normalizedName = (overlay?.enName || hotspot.label).toLowerCase()
  const vocabulary = hotspot.detail?.vocabulary ?? []
  const matchedVocabulary =
    vocabulary.find((item) => item.word.toLowerCase() === normalizedName) ??
    vocabulary.find((item) => normalizedName.includes(item.word.toLowerCase())) ??
    vocabulary[0]
  return {
    enName: overlay?.enName || hotspot.label,
    zhName: overlay?.zhName || hotspot.zhLabel,
    phonetic: matchedVocabulary?.phonetic,
    pronunciationText:
      overlay?.pronunciationText || hotspot.pronunciationText || hotspot.label,
    sentence: overlay?.simpleEnglishSentence || hotspot.sentence,
    translation: overlay?.chineseTranslation || hotspot.zh,
  }
}

function collectHotspotAudioTexts(hotspots: LayerDemoHotspot[]) {
  const texts: string[] = []
  for (const hotspot of hotspots) {
    const display = hotspotDisplay(hotspot)
    texts.push(display.pronunciationText)
    texts.push(display.sentence)
    if (hotspot.detail?.vocabulary.length) {
      for (const item of hotspot.detail.vocabulary) {
        texts.push(item.word)
        texts.push(item.example)
      }
    }
    if (hotspot.learningOverlay?.usefulVocabulary.length) {
      for (const item of hotspot.learningOverlay.usefulVocabulary) {
        texts.push(item.word)
        if (item.example) texts.push(item.example)
      }
    }
  }
  return texts
}

function hotspotPlacementBox(
  hotspot: LayerDemoHotspot,
  visualFrames?: Map<string, VisualHotspotFrame>,
) {
  return visualFrames?.get(hotspot.id)?.bbox ?? hotspot.mask?.bbox ?? hotspot.bbox
}

function isHotspotDrillBusy(hotspot: LayerDemoHotspot) {
  return (
    hotspot.drill?.state === "queued" ||
    hotspot.drill?.state === "generating" ||
    hotspot.drill?.state === "generating_child" ||
    hotspot.drill?.state === "generating_transition" ||
    hotspot.drill?.state === "tracking_transition"
  )
}

function hotspotDrillButtonLabel(hotspot: LayerDemoHotspot) {
  if (hotspot.drill?.state === "queued") return "细节页排队中"
  if (hotspot.drill?.state === "generating" || hotspot.drill?.state === "generating_child") {
    return "细节页生成中"
  }
  if (hotspot.drill?.state === "generating_transition") return "转场生成中"
  if (hotspot.drill?.state === "tracking_transition") return "轮廓准备中"
  if (hotspot.drill?.state === "failed") return "重新生成细节页"
  if (hotspot.drill?.state === "ready" && hotspot.drill.transitionId) {
    return "播放转场进入"
  }
  return "进入细节页"
}

function isLayerDemoControlTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest("[data-layer-demo-control='true']"))
  )
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function pointerTriangleStyle(input: {
  side: InlineLabelPointerSide
  pointerX: number
  pointerY: number
  size: number
  color: string
}): CSSProperties {
  const { side, pointerX, pointerY, size, color } = input
  if (side === "left") {
    return {
      left: -size,
      top: pointerY,
      transform: "translateY(-50%)",
      borderTop: `${size}px solid transparent`,
      borderBottom: `${size}px solid transparent`,
      borderRight: `${size}px solid ${color}`,
    }
  }
  if (side === "right") {
    return {
      right: -size,
      top: pointerY,
      transform: "translateY(-50%)",
      borderTop: `${size}px solid transparent`,
      borderBottom: `${size}px solid transparent`,
      borderLeft: `${size}px solid ${color}`,
    }
  }
  if (side === "top") {
    return {
      left: pointerX,
      top: -size,
      transform: "translateX(-50%)",
      borderLeft: `${size}px solid transparent`,
      borderRight: `${size}px solid transparent`,
      borderBottom: `${size}px solid ${color}`,
    }
  }
  return {
    left: pointerX,
    bottom: -size,
    transform: "translateX(-50%)",
    borderLeft: `${size}px solid transparent`,
    borderRight: `${size}px solid transparent`,
    borderTop: `${size}px solid ${color}`,
  }
}

function calloutArrowStyles(input: {
  side: InlineLabelPointerSide
  pointerX: number
  pointerY: number
  size: number
  fillColor?: string
  borderColor?: string
}) {
  const fillColor = input.fillColor ?? "hsl(var(--background))"
  const borderColor = input.borderColor ?? "hsl(var(--border))"
  return {
    borderStyle: pointerTriangleStyle({
      side: input.side,
      pointerX: input.pointerX,
      pointerY: input.pointerY,
      size: input.size + 1,
      color: borderColor,
    }),
    fillStyle: pointerTriangleStyle({
      side: input.side,
      pointerX: input.pointerX,
      pointerY: input.pointerY,
      size: input.size,
      color: fillColor,
    }),
  }
}

function rectIntersects(a: PixelRect, b: PixelRect) {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  )
}

function rectOverlapArea(a: PixelRect, b: PixelRect) {
  const xOverlap = Math.max(
    0,
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left),
  )
  const yOverlap = Math.max(
    0,
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top),
  )
  return xOverlap * yOverlap
}

function pointInRect(point: Point, rect: PixelRect) {
  return (
    point.x >= rect.left &&
    point.x <= rect.left + rect.width &&
    point.y >= rect.top &&
    point.y <= rect.top + rect.height
  )
}

function lineSegmentsIntersect(a: Point, b: Point, c: Point, d: Point) {
  const direction = (p: Point, q: Point, r: Point) =>
    (r.x - p.x) * (q.y - p.y) - (q.x - p.x) * (r.y - p.y)
  const onSegment = (p: Point, q: Point, r: Point) =>
    Math.min(p.x, q.x) <= r.x &&
    r.x <= Math.max(p.x, q.x) &&
    Math.min(p.y, q.y) <= r.y &&
    r.y <= Math.max(p.y, q.y)

  const d1 = direction(c, d, a)
  const d2 = direction(c, d, b)
  const d3 = direction(a, b, c)
  const d4 = direction(a, b, d)

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true
  }
  return (
    (Math.abs(d1) < 0.000001 && onSegment(c, d, a)) ||
    (Math.abs(d2) < 0.000001 && onSegment(c, d, b)) ||
    (Math.abs(d3) < 0.000001 && onSegment(a, b, c)) ||
    (Math.abs(d4) < 0.000001 && onSegment(a, b, d))
  )
}

function lineIntersectsRect(a: Point, b: Point, rect: PixelRect) {
  if (pointInRect(a, rect) || pointInRect(b, rect)) return true
  const topLeft = { x: rect.left, y: rect.top }
  const topRight = { x: rect.left + rect.width, y: rect.top }
  const bottomRight = { x: rect.left + rect.width, y: rect.top + rect.height }
  const bottomLeft = { x: rect.left, y: rect.top + rect.height }
  return (
    lineSegmentsIntersect(a, b, topLeft, topRight) ||
    lineSegmentsIntersect(a, b, topRight, bottomRight) ||
    lineSegmentsIntersect(a, b, bottomRight, bottomLeft) ||
    lineSegmentsIntersect(a, b, bottomLeft, topLeft)
  )
}

function overflowPenalty(rect: PixelRect, bounds: CanvasSize, margin: number) {
  return (
    Math.max(0, margin - rect.left) +
    Math.max(0, margin - rect.top) +
    Math.max(0, rect.left + rect.width + margin - bounds.width) +
    Math.max(0, rect.top + rect.height + margin - bounds.height)
  )
}

function clampRect(rect: PixelRect, bounds: CanvasSize, margin: number): PixelRect {
  return {
    ...rect,
    left: clamp(rect.left, margin, Math.max(margin, bounds.width - rect.width - margin)),
    top: clamp(rect.top, margin, Math.max(margin, bounds.height - rect.height - margin)),
  }
}

function estimateInlineLabelSize(hotspot: LayerDemoHotspot): {
  width: number
  height: number
} {
  const display = hotspotDisplay(hotspot)
  const audioAndPaddingWidth = 38
  const enWidth = display.enName.length * 6 + audioAndPaddingWidth
  const zhWidth = display.zhName.length * 8 + audioAndPaddingWidth
  return {
    width: clamp(Math.max(86, enWidth, zhWidth), 86, 136),
    height: 34,
  }
}

function reservedAnnotationRects(input: {
  canvasSize: CanvasSize
  wordListExpanded: boolean
  mobileSheetVisible?: boolean
  mobileSheetHeight?: number
}) {
  const { canvasSize, wordListExpanded, mobileSheetVisible, mobileSheetHeight } = input
  if (!canvasSize.width || !canvasSize.height) return []
  const margin = 12
  const toolWidth = Math.min(262, Math.max(220, canvasSize.width - margin * 2))
  const rects: PixelRect[] = [
    {
      left: Math.max(margin, canvasSize.width - toolWidth - margin),
      top: margin,
      width: toolWidth,
      height: 46,
    },
  ]
  if (wordListExpanded) {
    const panelWidth = Math.min(320, Math.max(240, canvasSize.width - margin * 2))
    rects.push({
      left: Math.max(margin, canvasSize.width - panelWidth - margin),
      top: margin,
      width: panelWidth,
      height: Math.min(460, Math.max(220, canvasSize.height - margin * 2)),
    })
  }
  if (mobileSheetVisible) {
    const reservedHeight = Math.min(
      canvasSize.height * 0.5,
      Math.max(96, mobileSheetHeight ?? canvasSize.height * 0.36),
    )
    rects.push({
      left: margin,
      top: Math.max(margin, canvasSize.height - reservedHeight - margin),
      width: Math.max(0, canvasSize.width - margin * 2),
      height: reservedHeight,
    })
  }
  return rects
}

function median(values: number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

function hotspotAnchorPoint(input: {
  hotspot: LayerDemoHotspot
  side: InlineLabelPointerSide
  canvasSize: CanvasSize
  visualFrames?: Map<string, VisualHotspotFrame>
}) {
  const { hotspot, side, canvasSize, visualFrames } = input
  const visualFrame = visualFrames?.get(hotspot.id)
  const contour = visualFrame?.contour ?? hotspot.mask?.contour ?? []
  const box = hotspotPlacementBox(hotspot, visualFrames)
  if (contour.length >= 3) {
    const points = contour.map((point) => ({
      x: point.x * canvasSize.width,
      y: point.y * canvasSize.height,
    }))
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const xBand = Math.max(4, (maxX - minX) * 0.18)
    const yBand = Math.max(4, (maxY - minY) * 0.18)
    if (side === "left") {
      const edge = points.filter((point) => point.x >= maxX - xBand)
      return { x: maxX, y: median(edge.map((point) => point.y)) }
    }
    if (side === "right") {
      const edge = points.filter((point) => point.x <= minX + xBand)
      return { x: minX, y: median(edge.map((point) => point.y)) }
    }
    if (side === "top") {
      const edge = points.filter((point) => point.y >= maxY - yBand)
      return { x: median(edge.map((point) => point.x)), y: maxY }
    }
    const edge = points.filter((point) => point.y <= minY + yBand)
    return { x: median(edge.map((point) => point.x)), y: minY }
  }

  const rect = {
    left: box.x * canvasSize.width,
    top: box.y * canvasSize.height,
    width: box.w * canvasSize.width,
    height: box.h * canvasSize.height,
  }
  if (side === "left") {
    return { x: rect.left + rect.width, y: rect.top + rect.height / 2 }
  }
  if (side === "right") {
    return { x: rect.left, y: rect.top + rect.height / 2 }
  }
  if (side === "top") {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height }
  }
  return { x: rect.left + rect.width / 2, y: rect.top }
}

function candidateInlineLabelRects(input: {
  hotspot: LayerDemoHotspot
  canvasSize: CanvasSize
  visualFrames?: Map<string, VisualHotspotFrame>
}) {
  const { hotspot, canvasSize, visualFrames } = input
  const box = hotspotPlacementBox(hotspot, visualFrames)
  const size = estimateInlineLabelSize(hotspot)
  const gap = 9
  const rect = {
    left: box.x * canvasSize.width,
    top: box.y * canvasSize.height,
    width: box.w * canvasSize.width,
    height: box.h * canvasSize.height,
  }
  const right = rect.left + rect.width
  const bottom = rect.top + rect.height
  const centerX = rect.left + rect.width / 2
  const centerY = rect.top + rect.height / 2
  const sideAnchor = (side: InlineLabelPointerSide) =>
    hotspotAnchorPoint({ hotspot, side, canvasSize, visualFrames })
  const labelRect = (left: number, top: number) => ({
    left,
    top,
    width: size.width,
    height: size.height,
  })

  return [
    {
      bias: 0,
      pointerSide: "left" as const,
      anchor: sideAnchor("left"),
      rect: labelRect(right + gap, centerY - size.height / 2),
    },
    {
      bias: 1,
      pointerSide: "right" as const,
      anchor: sideAnchor("right"),
      rect: labelRect(rect.left - size.width - gap, centerY - size.height / 2),
    },
    {
      bias: 2,
      pointerSide: "bottom" as const,
      anchor: sideAnchor("bottom"),
      rect: labelRect(centerX - size.width / 2, rect.top - size.height - gap),
    },
    {
      bias: 3,
      pointerSide: "top" as const,
      anchor: sideAnchor("top"),
      rect: labelRect(centerX - size.width / 2, bottom + gap),
    },
    {
      bias: 4,
      pointerSide: "left" as const,
      anchor: sideAnchor("left"),
      rect: labelRect(right + gap, rect.top - size.height - gap),
    },
    {
      bias: 5,
      pointerSide: "left" as const,
      anchor: sideAnchor("left"),
      rect: labelRect(right + gap, bottom + gap),
    },
    {
      bias: 6,
      pointerSide: "right" as const,
      anchor: sideAnchor("right"),
      rect: labelRect(rect.left - size.width - gap, rect.top - size.height - gap),
    },
    {
      bias: 7,
      pointerSide: "right" as const,
      anchor: sideAnchor("right"),
      rect: labelRect(rect.left - size.width - gap, bottom + gap),
    },
    {
      bias: 8,
      pointerSide: "left" as const,
      anchor: sideAnchor("left"),
      rect: labelRect(right + gap, centerY - size.height * 1.15),
    },
    {
      bias: 9,
      pointerSide: "left" as const,
      anchor: sideAnchor("left"),
      rect: labelRect(right + gap, centerY + size.height * 0.15),
    },
    {
      bias: 10,
      pointerSide: "right" as const,
      anchor: sideAnchor("right"),
      rect: labelRect(rect.left - size.width - gap, centerY - size.height * 1.15),
    },
    {
      bias: 11,
      pointerSide: "right" as const,
      anchor: sideAnchor("right"),
      rect: labelRect(rect.left - size.width - gap, centerY + size.height * 0.15),
    },
    {
      bias: 12,
      pointerSide: "bottom" as const,
      anchor: sideAnchor("bottom"),
      rect: labelRect(centerX - size.width * 0.85, rect.top - size.height - gap),
    },
    {
      bias: 13,
      pointerSide: "bottom" as const,
      anchor: sideAnchor("bottom"),
      rect: labelRect(centerX - size.width * 0.15, rect.top - size.height - gap),
    },
    {
      bias: 14,
      pointerSide: "top" as const,
      anchor: sideAnchor("top"),
      rect: labelRect(centerX - size.width * 0.85, bottom + gap),
    },
    {
      bias: 15,
      pointerSide: "top" as const,
      anchor: sideAnchor("top"),
      rect: labelRect(centerX - size.width * 0.15, bottom + gap),
    },
  ]
}

function inlineLabelAttachmentPoint(input: {
  rect: PixelRect
  side: InlineLabelPointerSide
  anchorX: number
  anchorY: number
}) {
  const { rect, side, anchorX, anchorY } = input
  const horizontalInset = Math.min(26, Math.max(16, rect.width / 3))
  const verticalInset = Math.min(18, Math.max(12, rect.height / 3))

  if (side === "left") {
    return {
      x: rect.left,
      y: clamp(anchorY, rect.top + verticalInset, rect.top + rect.height - verticalInset),
    }
  }
  if (side === "right") {
    return {
      x: rect.left + rect.width,
      y: clamp(anchorY, rect.top + verticalInset, rect.top + rect.height - verticalInset),
    }
  }
  if (side === "top") {
    return {
      x: clamp(anchorX, rect.left + horizontalInset, rect.left + rect.width - horizontalInset),
      y: rect.top,
    }
  }
  return {
    x: clamp(anchorX, rect.left + horizontalInset, rect.left + rect.width - horizontalInset),
    y: rect.top + rect.height,
  }
}

function scoreInlineLabelRect(input: {
  hotspotId: string
  rect: PixelRect
  rawRect: PixelRect
  occupiedRects: PixelRect[]
  objectRects: ObjectPixelRect[]
  connectorStart: Point
  connectorEnd: Point
  connectorLength: number
  canvasSize: CanvasSize
  margin: number
  bias: number
}) {
  const {
    hotspotId,
    rect,
    rawRect,
    occupiedRects,
    objectRects,
    connectorStart,
    connectorEnd,
    connectorLength,
    canvasSize,
    margin,
    bias,
  } = input
  const overflow = overflowPenalty(rawRect, canvasSize, margin)
  const overlap = occupiedRects.reduce((total, occupied) => {
    if (!rectIntersects(rect, occupied)) return total
    return total + rectOverlapArea(rect, occupied)
  }, 0)
  const objectOverlap = objectRects.reduce((total, objectRect) => {
    if (!rectIntersects(rect, objectRect)) return total
    const multiplier = objectRect.hotspotId === hotspotId ? 0.18 : 1
    return total + rectOverlapArea(rect, objectRect) * multiplier
  }, 0)
  const connectorLabelCrossings = occupiedRects.reduce(
    (total, occupied) =>
      total + (lineIntersectsRect(connectorStart, connectorEnd, occupied) ? 1 : 0),
    0,
  )
  const connectorObjectCrossings = objectRects.reduce((total, objectRect) => {
    if (objectRect.hotspotId === hotspotId) return total
    return total + (lineIntersectsRect(connectorStart, connectorEnd, objectRect) ? 1 : 0)
  }, 0)
  return (
    overflow * 60 +
    objectOverlap * 22 +
    overlap * 6 +
    connectorLabelCrossings * 180 +
    connectorObjectCrossings * 95 +
    connectorLength * 0.35 +
    bias * 3
  )
}

function computeInlineLabelPlacements(input: {
  hotspots: LayerDemoHotspot[]
  canvasSize: CanvasSize
  wordListExpanded: boolean
  mobileSheetVisible?: boolean
  mobileSheetHeight?: number
  visualFrames?: Map<string, VisualHotspotFrame>
}) {
  const {
    hotspots,
    canvasSize,
    wordListExpanded,
    mobileSheetVisible,
    mobileSheetHeight,
    visualFrames,
  } = input
  if (!canvasSize.width || !canvasSize.height) {
    return new Map<string, InlineLabelPlacement>()
  }

  const margin = 8
  const objectRects = hotspots.map((hotspot) => {
    const box = hotspotPlacementBox(hotspot, visualFrames)
    return {
      hotspotId: hotspot.id,
      left: box.x * canvasSize.width,
      top: box.y * canvasSize.height,
      width: box.w * canvasSize.width,
      height: box.h * canvasSize.height,
    }
  })
  const occupiedRects = reservedAnnotationRects({
    canvasSize,
    wordListExpanded,
    mobileSheetVisible,
    mobileSheetHeight,
  })
  const result = new Map<string, InlineLabelPlacement>()
  const sortedHotspots = [...hotspots].sort((a, b) => {
    const aBox = hotspotPlacementBox(a, visualFrames)
    const bBox = hotspotPlacementBox(b, visualFrames)
    return aBox.y - bBox.y || aBox.x - bBox.x
  })

  for (const hotspot of sortedHotspots) {
    const candidates = candidateInlineLabelRects({ hotspot, canvasSize, visualFrames })
      .map((candidate) => {
        const rect = clampRect(candidate.rect, canvasSize, margin)
        const attachment = inlineLabelAttachmentPoint({
          rect,
          side: candidate.pointerSide,
          anchorX: candidate.anchor.x,
          anchorY: candidate.anchor.y,
        })
        const connectorLength = Math.hypot(
          attachment.x - candidate.anchor.x,
          attachment.y - candidate.anchor.y,
        )
        return {
          ...candidate,
          rect,
          attachment,
          score: scoreInlineLabelRect({
            hotspotId: hotspot.id,
            rect,
            rawRect: candidate.rect,
            occupiedRects,
            objectRects,
            connectorStart: attachment,
            connectorEnd: candidate.anchor,
            connectorLength,
            canvasSize,
            margin,
            bias: candidate.bias,
          }),
        }
      })
      .sort((a, b) => a.score - b.score)

    const best = candidates[0]?.rect
    const bestCandidate = candidates[0]
    if (!best || !bestCandidate) continue
    occupiedRects.push(best)
    result.set(hotspot.id, {
      ...best,
      anchorX: bestCandidate.anchor.x,
      anchorY: bestCandidate.anchor.y,
      pointerX: bestCandidate.attachment.x,
      pointerY: bestCandidate.attachment.y,
      pointerSide: bestCandidate.pointerSide,
    })
  }

  return result
}

function clampBox(box: LayerDemoHotspot["bbox"]): LayerDemoHotspot["bbox"] {
  const x = clamp(Number(box.x) || 0, 0, 1)
  const y = clamp(Number(box.y) || 0, 0, 1)
  const w = clamp(Number(box.w) || 0, 0, 1)
  const h = clamp(Number(box.h) || 0, 0, 1)
  return {
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
  }
}

function findLoopTrackFrame(input: {
  trackSet: LayerDemoLoopTrackSet
  hotspotId: string
  ratio: number
}) {
  const object = input.trackSet.objects.find(
    (item) => item.hotspotId === input.hotspotId,
  )
  if (!object?.frames.length) return null
  const target = clamp(input.ratio, 0, 1)
  const visibleFrames = object.frames.filter((frame) => frame.visible)
  const frames = visibleFrames.length ? visibleFrames : object.frames
  return {
    object,
    frame: [...frames].sort(
      (a, b) => Math.abs(a.t - target) - Math.abs(b.t - target),
    )[0] ?? null,
  }
}

function loopVisualFrames(input: {
  page: LayerDemoPage
  trackSet?: LayerDemoLoopTrackSet
  ratio: number
}) {
  const result = new Map<string, VisualHotspotFrame>()
  if (!input.trackSet) return result
  for (const hotspot of input.page.hotspots) {
    const tracked = findLoopTrackFrame({
      trackSet: input.trackSet,
      hotspotId: hotspot.id,
      ratio: input.ratio,
    })
    if (!tracked?.frame) continue
    result.set(hotspot.id, {
      bbox: clampBox(tracked.frame.bbox),
      ...(tracked.frame.contour?.length ? { contour: tracked.frame.contour } : {}),
      ...(typeof tracked.frame.score === "number" ? { score: tracked.frame.score } : {}),
      trackingPrecision: tracked.object.trackingPrecision,
    })
  }
  return result
}

function pageMotionStatusLabel(input: {
  motionEnabled: boolean
  hasLoopVideo: boolean
  hasTrackSet: boolean
  qualityAccepted?: boolean
  qualityFallback?: string
  qualityKnown: boolean
  acceptanceAccepted?: boolean
  loopVideoFailed: boolean
}) {
  if (!input.motionEnabled) return ""
  if (input.loopVideoFailed) return ""
  if (!input.hasLoopVideo) return ""
  if (!input.hasTrackSet) return ""
  if (!input.qualityKnown) return ""
  if (input.qualityAccepted) return ""
  if (input.qualityFallback === "safe_base_image") return ""
  if (input.acceptanceAccepted === false) return ""
  return ""
}

type HoverCardPlacement = {
  cardStyle: CSSProperties
  connectorStyle: CSSProperties
  connectorArrowStyle: CSSProperties
  anchorDotStyle: CSSProperties
  arrowBorderStyle: CSSProperties
  arrowFillStyle: CSSProperties
}

function hoverCardStyle(
  hotspot: LayerDemoHotspot,
  canvasElement: HTMLDivElement | null,
  visualFrames?: Map<string, VisualHotspotFrame>,
): HoverCardPlacement {
  const box = hotspotPlacementBox(hotspot, visualFrames)
  const rect = canvasElement?.getBoundingClientRect()

  const canvasWidth = rect?.width ?? 0
  const canvasHeight = rect?.height ?? 0

  if (!canvasWidth || !canvasHeight) {
    return {
      cardStyle: {
        left: `${Math.min(92, Math.max(8, (box.x + box.w) * 100))}%`,
        top: `${Math.min(88, Math.max(12, box.y * 100))}%`,
        transform: "translate(10px, -100%)",
        width: "min(320px, calc(100% - 1.5rem))",
      },
      connectorStyle: { display: "none" },
      connectorArrowStyle: { display: "none" },
      anchorDotStyle: { display: "none" },
      arrowBorderStyle: calloutArrowStyles({
        side: "left",
        pointerX: 0,
        pointerY: 20,
        size: 8,
      }).borderStyle,
      arrowFillStyle: calloutArrowStyles({
        side: "left",
        pointerX: 0,
        pointerY: 20,
        size: 8,
      }).fillStyle,
    }
  }

  const margin = 12
  const gap = 28
  const cardWidth = Math.min(320, Math.max(220, canvasWidth - margin * 2))
  const cardHeight = clamp(canvasHeight * 0.54, 188, 224)
  const objectRect = {
    left: box.x * canvasWidth,
    top: box.y * canvasHeight,
    width: box.w * canvasWidth,
    height: box.h * canvasHeight,
  }
  const objectRight = objectRect.left + objectRect.width
  const objectBottom = objectRect.top + objectRect.height
  const objectCenterX = objectRect.left + objectRect.width / 2
  const objectCenterY = objectRect.top + objectRect.height / 2
  const reservedRects = reservedAnnotationRects({
    canvasSize: { width: canvasWidth, height: canvasHeight },
    wordListExpanded: false,
  })
  const candidates = [
    {
      left: objectRight + gap,
      top: objectCenterY - cardHeight / 2,
      notchSide: "left" as const,
      anchor: { x: objectRight, y: objectCenterY },
      bias: 0,
    },
    {
      left: objectRect.left - cardWidth - gap,
      top: objectCenterY - cardHeight / 2,
      notchSide: "right" as const,
      anchor: { x: objectRect.left, y: objectCenterY },
      bias: 1,
    },
    {
      left: objectCenterX - cardWidth / 2,
      top: objectRect.top - cardHeight - gap,
      notchSide: "bottom" as const,
      anchor: { x: objectCenterX, y: objectRect.top },
      bias: 2,
    },
    {
      left: objectCenterX - cardWidth / 2,
      top: objectBottom + gap,
      notchSide: "top" as const,
      anchor: { x: objectCenterX, y: objectBottom },
      bias: 3,
    },
  ]

  function candidateRect(candidate: {
    left: number
    top: number
    notchSide: InlineLabelPointerSide
    anchor: { x: number; y: number }
    bias: number
  }) {
    return {
      left: candidate.left,
      top: candidate.top,
      width: cardWidth,
      height: cardHeight,
    }
  }

  function overflowPenalty(rect: PixelRect) {
    const rightOverflow = Math.max(
      0,
      rect.left + rect.width + margin - canvasWidth,
    )
    const bottomOverflow = Math.max(
      0,
      rect.top + rect.height + margin - canvasHeight,
    )
    const leftOverflow = Math.max(0, margin - rect.left)
    const topOverflow = Math.max(0, margin - rect.top)
    return rightOverflow + bottomOverflow + leftOverflow + topOverflow
  }

  const best = candidates
    .map((candidate) => {
      const rawRect = candidateRect(candidate)
      const clampedRect = clampRect(
        rawRect,
        { width: canvasWidth, height: canvasHeight },
        margin,
      )
      const attachment = inlineLabelAttachmentPoint({
        rect: clampedRect,
        side: candidate.notchSide,
        anchorX: candidate.anchor.x,
        anchorY: candidate.anchor.y,
      })
      const reservedOverlap = reservedRects.reduce((total, reservedRect) => {
        if (!rectIntersects(clampedRect, reservedRect)) return total
        return total + rectOverlapArea(clampedRect, reservedRect)
      }, 0)
      const objectOverlap = rectIntersects(clampedRect, objectRect)
        ? rectOverlapArea(clampedRect, objectRect)
        : 0
      const connectorLength = Math.hypot(
        attachment.x - candidate.anchor.x,
        attachment.y - candidate.anchor.y,
      )
      return {
        ...candidate,
        rect: clampedRect,
        attachment,
        penalty:
          overflowPenalty(rawRect) * 80 +
          objectOverlap * 18 +
          reservedOverlap * 26 +
          connectorLength * 0.3 +
          candidate.bias * 8,
      }
    })
    .sort((a, b) => a.penalty - b.penalty)[0]

  const cardLeft = best.rect.left
  const cardTop = best.rect.top
  const cardRect = {
    left: cardLeft,
    top: cardTop,
    width: cardWidth,
    height: cardHeight,
  }
  const attachment = inlineLabelAttachmentPoint({
    rect: cardRect,
    side: best.notchSide,
    anchorX: best.anchor.x,
    anchorY: best.anchor.y,
  })
  const pointerStartX = attachment.x - cardLeft
  const pointerStartY = attachment.y - cardTop
  const connectorLength = Math.hypot(
    attachment.x - best.anchor.x,
    attachment.y - best.anchor.y,
  )
  const connectorAngle =
    (Math.atan2(best.anchor.y - attachment.y, best.anchor.x - attachment.x) *
      180) /
    Math.PI
  const connectorRadians = (connectorAngle * Math.PI) / 180
  const connectorArrowOffset = clamp(connectorLength * 0.42, 12, 18)
  const arrowStyles = calloutArrowStyles({
    side: best.notchSide,
    pointerX: pointerStartX,
    pointerY: pointerStartY,
    size: 8,
    fillColor: "hsl(var(--background))",
    borderColor: "hsl(var(--border))",
  })

  return {
    cardStyle: {
      left: cardLeft,
      top: cardTop,
      width: cardWidth,
      height: cardHeight,
    },
    connectorStyle: {
      left: attachment.x,
      top: attachment.y,
      width: connectorLength,
      height: 2,
      transform: `rotate(${connectorAngle}deg)`,
    },
    connectorArrowStyle: {
      left: best.anchor.x - Math.cos(connectorRadians) * connectorArrowOffset,
      top: best.anchor.y - Math.sin(connectorRadians) * connectorArrowOffset,
      transform: `translate(-50%, -50%) rotate(${connectorAngle}deg)`,
      borderTop: "5px solid transparent",
      borderBottom: "5px solid transparent",
      borderLeft: "9px solid hsl(var(--primary))",
    },
    anchorDotStyle: {
      left: best.anchor.x,
      top: best.anchor.y,
      transform: "translate(-50%, -50%)",
    },
    arrowBorderStyle: arrowStyles.borderStyle,
    arrowFillStyle: arrowStyles.fillStyle,
  }
}

function HoverLearningCard({
  hotspot,
  canvasElement,
  visualFrames,
  onShowDetail,
  onClose,
  onKeepHover,
  onReleaseHover,
}: {
  hotspot: LayerDemoHotspot
  canvasElement: HTMLDivElement | null
  visualFrames?: Map<string, VisualHotspotFrame>
  onShowDetail: () => void
  onClose: () => void
  onKeepHover: () => void
  onReleaseHover: () => void
}) {
  const display = hotspotDisplay(hotspot)
  const placement = hoverCardStyle(hotspot, canvasElement, visualFrames)
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-[19] origin-left rounded-full bg-primary/50 shadow-[0_0_0_1px_rgba(255,255,255,0.85),0_1px_4px_rgba(15,23,42,0.16)]"
        style={placement.connectorStyle}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-[19] h-0 w-0 drop-shadow-[0_1px_1px_rgba(255,255,255,0.95)]"
        style={placement.connectorArrowStyle}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-[19] h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background/85 shadow-[0_0_0_1px_rgba(15,23,42,0.14),0_1px_5px_rgba(15,23,42,0.18)]"
        style={placement.anchorDotStyle}
      />
      <div
        data-layer-demo-control="true"
        className="pointer-events-auto absolute z-20 overflow-visible rounded-lg border border-border/80 bg-background/92 p-3 text-sm shadow-xl backdrop-blur"
        style={placement.cardStyle}
        onPointerEnter={onKeepHover}
        onPointerLeave={onReleaseHover}
        onPointerMove={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={placement.arrowBorderStyle}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={placement.arrowFillStyle}
        />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words font-semibold leading-5 text-foreground">
              {display.enName}
            </p>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="shrink-0">{display.zhName}</span>
              {display.phonetic ? (
                <span className="font-mono">
                  {display.phonetic}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label={`播放 ${display.enName}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground transition hover:text-foreground"
              onClick={(event) => {
                event.stopPropagation()
                playOpenFlipbookAudio(display.pronunciationText)
              }}
            >
              <Volume2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="关闭单词详情"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
              onClick={(event) => {
                event.stopPropagation()
                onClose()
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <button
          type="button"
          aria-label={`播放句子 ${display.sentence}`}
          className="mt-3 block w-full rounded-md bg-secondary px-3 py-2 text-left text-xs leading-5 text-foreground transition hover:bg-primary/10"
          onClick={(event) => {
            event.stopPropagation()
            playOpenFlipbookAudio(display.sentence)
          }}
        >
          {display.sentence}
        </button>
        <p className="mt-2 line-clamp-3 text-xs leading-5 text-muted-foreground">
          {display.translation}
        </p>
        <button
          type="button"
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/30 hover:bg-primary/10"
          onClick={(event) => {
            event.stopPropagation()
            onShowDetail()
          }}
        >
          <BookOpenText className="h-3.5 w-3.5" />
          查看单词详解
        </button>
      </div>
    </>
  )
}

function AnnotationModeIcon({ mode }: { mode: AnnotationMode }) {
  if (mode === "off") return <EyeOff className="h-3.5 w-3.5" />
  if (mode === "labels") return <Tags className="h-3.5 w-3.5" />
  return <MessageSquareText className="h-3.5 w-3.5" />
}

function HotspotInlineLabel({
  hotspot,
  placement,
  active,
  onShowDetail,
  onHoverHotspot,
}: {
  hotspot: LayerDemoHotspot
  placement: InlineLabelPlacement
  active: boolean
  onShowDetail: (hotspot: LayerDemoHotspot) => void
  onHoverHotspot: (hotspotId: string | null) => void
}) {
  const display = hotspotDisplay(hotspot)
  const pointerDx = placement.anchorX - placement.pointerX
  const pointerDy = placement.anchorY - placement.pointerY
  const pointerLength = Math.hypot(pointerDx, pointerDy)
  const pointerAngle = (Math.atan2(pointerDy, pointerDx) * 180) / Math.PI
  const pointerStartX = placement.pointerX - placement.left
  const pointerStartY = placement.pointerY - placement.top
  const arrowStyles = calloutArrowStyles({
    side: placement.pointerSide,
    pointerX: pointerStartX,
    pointerY: pointerStartY,
    size: 5,
    fillColor: active
      ? "hsl(var(--background))"
      : "hsl(var(--background) / 0.86)",
    borderColor: "hsl(var(--background) / 0.72)",
  })

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-[9] origin-left rounded-full bg-background/70 shadow-[0_0_0_1px_rgba(15,23,42,0.08)]"
        style={{
          left: placement.pointerX,
          top: placement.pointerY,
          width: pointerLength,
          height: 1.5,
          transform: `rotate(${pointerAngle}deg)`,
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-[9] h-1.5 w-1.5 rounded-full bg-background/85 ring-1 ring-foreground/10"
        style={{
          left: placement.anchorX,
          top: placement.anchorY,
          transform: "translate(-50%, -50%)",
        }}
      />
      <div
        data-layer-demo-control="true"
        className={cn(
          "pointer-events-auto absolute z-10 flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 text-left shadow-sm backdrop-blur-md transition md:gap-1.5 md:rounded-[10px] md:px-2 md:py-1.5",
          active
            ? "border-primary/45 bg-background/92 text-foreground shadow-md"
            : "border-background/70 bg-background/74 text-foreground/95 hover:border-primary/35 hover:bg-background/90",
        )}
        style={{
          left: placement.left,
          top: placement.top,
          width: placement.width,
        }}
        onPointerEnter={(event) => {
          event.stopPropagation()
          onHoverHotspot(hotspot.id)
        }}
        onPointerMove={(event) => event.stopPropagation()}
        onPointerLeave={(event) => {
          event.stopPropagation()
          onHoverHotspot(null)
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={arrowStyles.borderStyle}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={arrowStyles.fillStyle}
        />
        <button
          type="button"
          aria-label={`查看 ${display.enName} 单词详解`}
          className="relative min-w-0 flex-1 text-left"
          onClick={(event) => {
            event.stopPropagation()
            onShowDetail(hotspot)
          }}
        >
          <span className="block truncate text-[10px] font-semibold leading-3 text-foreground md:text-[11px] md:leading-3.5">
            {display.enName}
          </span>
          <span className="block truncate text-[9px] leading-3 text-muted-foreground md:mt-0.5 md:text-[10px]">
            {display.zhName}
          </span>
        </button>
        <button
          type="button"
          aria-label={`播放 ${display.enName}`}
          className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-background/75 text-muted-foreground transition hover:text-primary md:h-7 md:w-7"
          onClick={(event) => {
            event.stopPropagation()
            playOpenFlipbookAudio(display.pronunciationText)
          }}
        >
          <Volume2 className="h-3 w-3 md:h-3.5 md:w-3.5" />
        </button>
      </div>
    </>
  )
}

function HotspotInlineLabels({
  page,
  placements,
  selectedHotspotId,
  hoveredHotspotId,
  onShowDetail,
  onHoverHotspot,
}: {
  page: LayerDemoPage
  placements: Map<string, InlineLabelPlacement>
  selectedHotspotId: string | null
  hoveredHotspotId: string | null
  onShowDetail: (hotspot: LayerDemoHotspot) => void
  onHoverHotspot: (hotspotId: string | null) => void
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {page.hotspots.map((hotspot) => {
        const placement = placements.get(hotspot.id)
        if (!placement) return null
        const active =
          selectedHotspotId === hotspot.id || hoveredHotspotId === hotspot.id
        return (
          <HotspotInlineLabel
            key={hotspot.id}
            hotspot={hotspot}
            placement={placement}
            active={active}
            onShowDetail={onShowDetail}
            onHoverHotspot={onHoverHotspot}
          />
        )
      })}
    </div>
  )
}

function HotspotHoverLabel({
  hotspot,
  placement,
}: {
  hotspot: LayerDemoHotspot
  placement: InlineLabelPlacement
}) {
  const display = hotspotDisplay(hotspot)
  const pointerDx = placement.anchorX - placement.pointerX
  const pointerDy = placement.anchorY - placement.pointerY
  const pointerLength = Math.hypot(pointerDx, pointerDy)
  const pointerAngle = (Math.atan2(pointerDy, pointerDx) * 180) / Math.PI
  const pointerStartX = placement.pointerX - placement.left
  const pointerStartY = placement.pointerY - placement.top
  const arrowStyles = calloutArrowStyles({
    side: placement.pointerSide,
    pointerX: pointerStartX,
    pointerY: pointerStartY,
    size: 5,
    fillColor: "hsl(var(--background) / 0.92)",
    borderColor: "hsl(var(--background) / 0.76)",
  })

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-[9] origin-left rounded-full bg-background/70 shadow-[0_0_0_1px_rgba(15,23,42,0.08)]"
        style={{
          left: placement.pointerX,
          top: placement.pointerY,
          width: pointerLength,
          height: 1.5,
          transform: `rotate(${pointerAngle}deg)`,
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-[9] h-1.5 w-1.5 rounded-full bg-background/85 ring-1 ring-foreground/10"
        style={{
          left: placement.anchorX,
          top: placement.anchorY,
          transform: "translate(-50%, -50%)",
        }}
      />
      <div
        className="pointer-events-none absolute z-10 rounded-[10px] border border-background/75 bg-background/90 px-2 py-1.5 text-left shadow-md backdrop-blur-md"
        style={{
          left: placement.left,
          top: placement.top,
          width: placement.width,
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={arrowStyles.borderStyle}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={arrowStyles.fillStyle}
        />
        <span className="block truncate text-[11px] font-semibold leading-3.5 text-foreground">
          {display.enName}
        </span>
        <span className="mt-0.5 block truncate text-[10px] leading-3 text-muted-foreground">
          {display.zhName}
        </span>
      </div>
    </>
  )
}

function HotspotHoverLabelLayer({
  hotspot,
  placement,
}: {
  hotspot: LayerDemoHotspot
  placement: InlineLabelPlacement
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      <HotspotHoverLabel hotspot={hotspot} placement={placement} />
    </div>
  )
}

function HotspotWordList({
  page,
  selectedHotspotId,
  hoveredHotspotId,
  annotationMode,
  expanded,
  detailHotspotId,
  onAnnotationModeChange,
  onExpandedChange,
  onShowDetailHotspot,
  onDrillHotspot,
  activeDrillHotspotId,
  globalInteractionLocked,
  onEnterList,
  onClose,
  onBackToList,
}: {
  page: LayerDemoPage
  selectedHotspotId: string | null
  hoveredHotspotId: string | null
  annotationMode: AnnotationMode
  expanded: boolean
  detailHotspotId: string | null
  onAnnotationModeChange: (mode: AnnotationMode) => void
  onExpandedChange: (expanded: boolean) => void
  onShowDetailHotspot: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot?: (hotspot: LayerDemoHotspot) => void
  activeDrillHotspotId?: string | null
  globalInteractionLocked: boolean
  onEnterList: () => void
  onClose: () => void
  onBackToList: () => void
}) {
  const detailHotspot =
    page.hotspots.find((hotspot) => hotspot.id === detailHotspotId) ?? null
  const detailDisplay = detailHotspot ? hotspotDisplay(detailHotspot) : null
  const detailHotspotBusy = detailHotspot
    ? isHotspotDrillBusy(detailHotspot) ||
      activeDrillHotspotId === detailHotspot.id
    : false
  const detailHotspotButtonDisabled =
    globalInteractionLocked || detailHotspotBusy

  return (
    <div
      data-layer-demo-control="true"
      className="pointer-events-none absolute bottom-3 right-3 top-3 z-30 flex max-w-[calc(100%-1.5rem)] flex-col items-end"
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div
        className="pointer-events-auto flex items-center gap-2"
        onPointerEnter={(event) => {
          event.stopPropagation()
          onEnterList()
        }}
        onPointerMove={(event) => event.stopPropagation()}
        onPointerLeave={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <div
          className="flex min-w-0 items-center rounded-lg border border-border/80 bg-background/90 p-1 shadow-lg backdrop-blur"
          aria-label="图片标注模式"
        >
          {ANNOTATION_MODE_OPTIONS.map((option) => {
            const active = annotationMode === option.mode
            return (
              <button
                key={option.mode}
                type="button"
                aria-pressed={active}
                aria-label={option.title}
                title={option.title}
                className={cn(
                  "inline-flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-medium transition",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
                onClick={(event) => {
                  event.stopPropagation()
                  onAnnotationModeChange(option.mode)
                }}
              >
                <AnnotationModeIcon mode={option.mode} />
                <span>{option.label}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label={expanded ? "收起单词列表" : "展开单词列表"}
          title={expanded ? "收起单词列表" : "展开单词列表"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/80 bg-background/90 text-muted-foreground shadow-lg backdrop-blur transition hover:text-foreground"
          onClick={(event) => {
            event.stopPropagation()
            onExpandedChange(!expanded)
          }}
        >
          <ListChecks className="h-5 w-5" />
        </button>
      </div>
      {expanded ? (
        <div
          className="pointer-events-auto mt-2 flex w-[min(282px,calc(100vw-2rem))] min-h-0 max-h-[calc(100%_-_3rem)] flex-none flex-col overflow-hidden rounded-lg border border-border/80 bg-background/92 p-2 text-sm shadow-lg backdrop-blur"
          onPointerEnter={(event) => {
            event.stopPropagation()
            onEnterList()
          }}
          onPointerMove={(event) => event.stopPropagation()}
          onPointerLeave={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {detailHotspot && detailDisplay ? (
            <div className="min-h-0 overflow-y-auto p-1.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label="返回单词列表"
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-secondary px-2 text-xs font-medium text-muted-foreground transition hover:text-foreground"
                  onClick={(event) => {
                    event.stopPropagation()
                    onBackToList()
                  }}
                >
                  <ArrowLeft className="h-4 w-4" />
                  返回
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`播放 ${detailDisplay.enName}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground transition hover:text-foreground"
                    onClick={(event) => {
                      event.stopPropagation()
                      playOpenFlipbookAudio(detailDisplay.pronunciationText)
                    }}
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="关闭单词详情"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                    onClick={(event) => {
                      event.stopPropagation()
                      onClose()
                    }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <p className="break-words text-base font-semibold leading-5 text-foreground">
                  {detailDisplay.enName}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span>{detailDisplay.zhName}</span>
                  {detailDisplay.phonetic ? (
                    <span className="font-mono">{detailDisplay.phonetic}</span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                aria-label={`播放句子 ${detailDisplay.sentence}`}
                className="mt-3 flex w-full items-start gap-2 rounded-md bg-secondary px-2.5 py-2 text-left text-xs leading-5 text-foreground transition hover:bg-primary/10"
                onClick={(event) => {
                  event.stopPropagation()
                  playOpenFlipbookAudio(detailDisplay.sentence)
                }}
              >
                <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span>{detailDisplay.sentence}</span>
              </button>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {detailDisplay.translation}
              </p>

              {detailHotspot.detail ? (
                <section className="mt-3 space-y-1 rounded-md border border-border bg-background px-2.5 py-2 text-xs leading-5">
                  <p className="font-medium leading-5 text-foreground">
                    {detailHotspot.detail.title}
                  </p>
                  <p className="line-clamp-3 text-muted-foreground">
                    {detailHotspot.detail.summary}
                  </p>
                </section>
              ) : null}

              {detailHotspot.detail?.vocabulary.length ? (
                <section className="mt-2 space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    相关表达
                  </p>
                  {detailHotspot.detail.vocabulary.slice(0, 2).map((item) => (
                    <div
                      key={`${item.word}-${item.example}`}
                      className="rounded-md bg-secondary px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-medium text-foreground transition hover:text-primary"
                        aria-label={`播放单词 ${item.word}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          playOpenFlipbookAudio(item.word)
                        }}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {item.word}
                      </button>
                      <p className="text-xs text-muted-foreground">
                        {item.meaning ?? item.zh}
                      </p>
                    </div>
                  ))}
                </section>
              ) : null}

              {onDrillHotspot ? (
                <button
                  type="button"
                  className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-60"
                  disabled={detailHotspotButtonDisabled}
                  onClick={(event) => {
                    event.stopPropagation()
                    onDrillHotspot(detailHotspot)
                  }}
                >
                  {detailHotspotBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                  {hotspotDrillButtonLabel(detailHotspot)}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="mb-1 flex items-center justify-between px-2 py-1">
                <p className="text-xs font-medium text-foreground">
                  {"title" in page && typeof page.title === "string"
                    ? page.title
                    : page.userPrompt || "测试词汇"}
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {page.hotspots.length}
                  </span>
                  <button
                    type="button"
                    aria-label="关闭单词列表"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                    onClick={(event) => {
                      event.stopPropagation()
                      onClose()
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {page.hotspots.map((hotspot) => {
                  const display = hotspotDisplay(hotspot)
                  const active =
                    selectedHotspotId === hotspot.id || hoveredHotspotId === hotspot.id
                  return (
                    <div
                      key={hotspot.id}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-2 transition",
                        active ? "bg-primary/10 text-foreground" : "hover:bg-secondary",
                      )}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={(event) => {
                          event.stopPropagation()
                          onShowDetailHotspot(hotspot)
                        }}
                      >
                        <span className="block truncate text-xs font-medium">
                          {display.enName}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {display.zhName}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`播放 ${display.enName}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground transition hover:text-foreground"
                        onClick={(event) => {
                          event.stopPropagation()
                          playOpenFlipbookAudio(display.pronunciationText)
                        }}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}

export function LayerDemoCanvas({
  page,
  selectedHotspotId,
  motionEnabled = false,
  clickMode = "select",
  interactionStyle = "mask",
  interactionLayout = "floating-panel",
  mobileSheetVisible = false,
  mobileSheetHeight = 0,
  doubleClickToDrill = true,
  activeDrillHotspotId = null,
  globalInteractionLocked = false,
  activeTransition,
  activeTransitionHotspot,
  activeTrackSet,
  hoveredHotspotId: controlledHoveredHotspotId,
  onSelectHotspot,
  onHoverHotspot,
  onDrillHotspot,
  onOpenMobileSheet,
  onCanvasBackgroundClick,
  onTransitionEnded,
  onTransitionCancel,
}: LayerDemoCanvasProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const loopVideoRef = useRef<HTMLVideoElement | null>(null)
  const hoverClearTimerRef = useRef<number | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [loopVideoFailed, setLoopVideoFailed] = useState(false)
  const [loopRatio, setLoopRatio] = useState(0)
  const [smoothedVisualFrames, setSmoothedVisualFrames] = useState<
    Map<string, VisualHotspotFrame>
  >(new Map())
  const [internalHoveredHotspotId, setInternalHoveredHotspotId] = useState<string | null>(null)
  const [annotationMode, setAnnotationMode] = useState<AnnotationMode>("labels")
  const [wordListExpanded, setWordListExpanded] = useState(false)
  const [detailHotspotId, setDetailHotspotId] = useState<string | null>(null)
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({ width: 0, height: 0 })
  const [speakingText, setSpeakingText] = useState<string | null>(null)
  const hoveredHotspotId = controlledHoveredHotspotId ?? internalHoveredHotspotId
  const clearHoverTimer = () => {
    if (hoverClearTimerRef.current === null) return
    window.clearTimeout(hoverClearTimerRef.current)
    hoverClearTimerRef.current = null
  }
  const setHoveredHotspotId = (value: string | null) => {
    if (value) clearHoverTimer()
    setInternalHoveredHotspotId(value)
    onHoverHotspot?.(value)
  }
  const scheduleHoverClear = () => {
    if (hoverClearTimerRef.current !== null) return
    hoverClearTimerRef.current = window.setTimeout(() => {
      hoverClearTimerRef.current = null
      setHoveredHotspotId(null)
    }, 160)
  }

  useEffect(() => {
    setImageFailed(false)
    setLoopVideoFailed(false)
    setWordListExpanded(false)
    setDetailHotspotId(null)
    clearHoverTimer()
    setHoveredHotspotId(null)
  }, [page?.id])

  useEffect(() => {
    const element = canvasRef.current
    if (!element) return undefined
    const canvasElement = element

    function updateCanvasSize() {
      const rect = canvasElement.getBoundingClientRect()
      setCanvasSize({ width: rect.width, height: rect.height })
    }

    updateCanvasSize()
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateCanvasSize)
      return () => window.removeEventListener("resize", updateCanvasSize)
    }

    const resizeObserver = new ResizeObserver(updateCanvasSize)
    resizeObserver.observe(canvasElement)
    return () => resizeObserver.disconnect()
  }, [page?.id])

  useEffect(() => {
    return () => {
      clearHoverTimer()
    }
  }, [])

  useEffect(() => {
    if (!page?.hotspots.length) return
    preloadOpenFlipbookAudio(collectHotspotAudioTexts(page.hotspots))
  }, [page?.id, page?.hotspots])

  useEffect(() => {
    function handleAudioState(event: Event) {
      const detail = (event as CustomEvent<{ state?: string; text?: string }>).detail
      if (detail?.state === "playing" && detail.text) {
        setSpeakingText(detail.text)
      } else if (detail?.state === "ended") {
        setSpeakingText(null)
      }
    }
    window.addEventListener("openflipbook-audio-state", handleAudioState)
    return () => window.removeEventListener("openflipbook-audio-state", handleAudioState)
  }, [])

  const loopTrackSet =
    page && "loopTrackSet" in page
      ? (page.loopTrackSet as LayerDemoLoopTrackSet | undefined)
      : undefined
  const loopQuality =
    page && "loopQuality" in page
      ? (page.loopQuality as { accepted?: boolean; fallback?: string } | undefined)
      : undefined
  const loopVideoUrl =
    motionEnabled && page && "loopVideoUrl" in page
      ? (page.loopVideoUrl as string | undefined)
      : undefined
  const showLoopVideo = Boolean(
    loopVideoUrl &&
      !loopVideoFailed &&
      loopQuality?.accepted === true &&
      loopTrackSet?.objects?.length,
  )
  const motionStatusLabel = pageMotionStatusLabel({
    motionEnabled,
    hasLoopVideo: Boolean(loopVideoUrl),
    hasTrackSet: Boolean(loopTrackSet?.objects?.length),
    qualityAccepted: loopQuality?.accepted,
    qualityFallback: loopQuality?.fallback,
    qualityKnown: Boolean(loopQuality),
    acceptanceAccepted:
      page && "acceptanceReport" in page
        ? (page.acceptanceReport as { accepted?: boolean } | undefined)?.accepted
        : undefined,
    loopVideoFailed,
  })
  const visualFrames = useMemo(
    () =>
      page
        ? loopVisualFrames({
            page,
            trackSet: showLoopVideo ? loopTrackSet : undefined,
            ratio: loopRatio,
          })
        : new Map<string, VisualHotspotFrame>(),
    [loopRatio, loopTrackSet, page, showLoopVideo],
  )
  useEffect(() => {
    setSmoothedVisualFrames((previous) => {
      if (!visualFrames.size) return visualFrames
      const next = new Map<string, VisualHotspotFrame>()
      for (const [hotspotId, frame] of visualFrames) {
        const existing = previous.get(hotspotId)
        if (!existing) {
          next.set(hotspotId, frame)
          continue
        }
        const lerp = 0.18
        const bbox = clampBox({
          x: existing.bbox.x + (frame.bbox.x - existing.bbox.x) * lerp,
          y: existing.bbox.y + (frame.bbox.y - existing.bbox.y) * lerp,
          w: existing.bbox.w + (frame.bbox.w - existing.bbox.w) * lerp,
          h: existing.bbox.h + (frame.bbox.h - existing.bbox.h) * lerp,
        })
        next.set(hotspotId, {
          ...frame,
          bbox,
        })
      }
      return next
    })
  }, [visualFrames])
  const cleanMode = interactionStyle === "clean"
  const eventOnlyMode = interactionLayout === "event-only"
  const maxVisibleHotspotLabels = eventOnlyMode ? 4 : 5
  const visibleHotspots = useMemo(() => {
    if (!eventOnlyMode || !page) return page?.hotspots ?? []
    const activeId = selectedHotspotId ?? hoveredHotspotId
    const sorted = [...page.hotspots].sort((a, b) => {
      if (a.id === activeId) return -1
      if (b.id === activeId) return 1
      const aFrame = smoothedVisualFrames.get(a.id)
      const bFrame = smoothedVisualFrames.get(b.id)
      const aPrecision =
        aFrame?.trackingPrecision === "high"
          ? 2
          : aFrame?.trackingPrecision === "medium"
            ? 1
            : 0
      const bPrecision =
        bFrame?.trackingPrecision === "high"
          ? 2
          : bFrame?.trackingPrecision === "medium"
            ? 1
            : 0
      const precisionDelta = bPrecision - aPrecision
      if (precisionDelta !== 0) return precisionDelta
      const aBox = hotspotPlacementBox(a, smoothedVisualFrames)
      const bBox = hotspotPlacementBox(b, smoothedVisualFrames)
      return bBox.w * bBox.h - aBox.w * aBox.h
    })
    return sorted.slice(0, maxVisibleHotspotLabels)
  }, [
    eventOnlyMode,
    hoveredHotspotId,
    maxVisibleHotspotLabels,
    page,
    selectedHotspotId,
    smoothedVisualFrames,
  ])
  const inlineLabelPlacements = useMemo(
    () =>
      computeInlineLabelPlacements({
        hotspots: visibleHotspots,
        canvasSize,
        wordListExpanded,
        mobileSheetVisible,
        mobileSheetHeight,
        visualFrames: smoothedVisualFrames,
      }),
    [
      canvasSize,
      mobileSheetHeight,
      mobileSheetVisible,
      smoothedVisualFrames,
      visibleHotspots,
      wordListExpanded,
    ],
  )

  if (!page) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-[1.35rem] border border-dashed border-[#cdeaf6] bg-[#edf9ff] text-center shadow-[0_20px_58px_-42px_rgba(14,116,144,0.85)] md:rounded-3xl">
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.72),rgba(232,247,255,0.94))]" />
        <div className="absolute left-[10%] top-[16%] h-[38%] w-[20%] rounded-2xl border border-[#bfe5f8] bg-white/78 shadow-sm" />
        <div className="absolute left-[38%] top-[16%] h-[36%] w-[32%] rounded-2xl border-4 border-[#8bd8ff] bg-[#dff5ff]/88 shadow-sm" />
        <div className="absolute bottom-[14%] left-[18%] h-[22%] w-[22%] rounded-2xl bg-[#f6b36b] shadow-sm" />
        <div className="absolute bottom-[16%] right-[15%] h-[28%] w-[18%] rounded-[1.2rem] bg-[#0ea5e9] shadow-sm" />
        <div className="absolute left-[31%] top-[56%] h-5 w-16 rounded-full border border-white/80 bg-white/86 shadow-sm" />
        <div className="absolute right-[18%] top-[38%] h-5 w-16 rounded-full border border-white/80 bg-white/86 shadow-sm" />
        <div className="absolute inset-0 grid place-items-center px-6">
          <div className="max-w-sm rounded-2xl border border-[#cdeaf6] bg-white/88 px-4 py-3 shadow-[0_18px_42px_-32px_rgba(14,116,144,0.85)] backdrop-blur">
            <MousePointerClick className="mx-auto mb-2 h-7 w-7 text-[#0ea5e9]" />
            <p className="text-sm font-semibold text-[#0f172a]">生成后可以点物品学单词</p>
            <p className="mt-1 text-xs leading-5 text-[#6d7680]">
              单词会贴着物品，点击后可以听发音、看例句、进入下一层细节页。
            </p>
          </div>
        </div>
      </div>
    )
  }

  const selectedHotspot =
    page.hotspots.find((hotspot) => hotspot.id === selectedHotspotId) ?? null
  const hoveredHotspot =
    page.hotspots.find((hotspot) => hotspot.id === hoveredHotspotId) ?? null
  const activeHotspot = hoveredHotspot ?? selectedHotspot
  const speakingHotspot =
    speakingText && page
      ? page.hotspots.find((hotspot) => {
          const display = hotspotDisplay(hotspot)
          return [
            display.pronunciationText,
            display.sentence,
            display.enName,
            hotspot.label,
          ]
            .map((value) => value.trim().toLowerCase())
            .includes(speakingText.trim().toLowerCase())
        }) ?? null
      : null
  const feedbackHotspot = speakingHotspot ?? activeHotspot
  const hoverDetailEnabled =
    cleanMode && !eventOnlyMode && annotationMode === "detail" && !wordListExpanded
  const inlineLabelsEnabled = cleanMode && annotationMode === "labels"
  const hoverLabelEnabled =
    cleanMode && !eventOnlyMode && annotationMode === "off" && !wordListExpanded
  const hoverLabelPlacement = hoveredHotspot
    ? inlineLabelPlacements.get(hoveredHotspot.id)
    : undefined

  function handleAnnotationModeChange(mode: AnnotationMode) {
    setAnnotationMode(mode)
    if (mode !== "detail" && mode !== "off") {
      clearHoverTimer()
      setHoveredHotspotId(null)
    }
  }

  function showWordDetail(hotspot: LayerDemoHotspot) {
    if (eventOnlyMode && onOpenMobileSheet) {
      setHoveredHotspotId(null)
      onSelectHotspot(hotspot)
      onOpenMobileSheet(hotspot)
      return
    }
    setWordListExpanded(true)
    setDetailHotspotId(hotspot.id)
    setHoveredHotspotId(null)
    onSelectHotspot(hotspot)
  }

  function backToWordList() {
    setDetailHotspotId(null)
    setWordListExpanded(true)
  }

  function closeWordPanel() {
    setDetailHotspotId(null)
    setWordListExpanded(false)
    setHoveredHotspotId(null)
  }

  function clientPointToCanvasPoint(input: {
    clientX: number
    clientY: number
    currentTarget: HTMLDivElement
  }) {
    const rect = input.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (input.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (input.clientY - rect.top) / rect.height)),
    }
  }

  function eventToPoint(event: React.PointerEvent<HTMLDivElement>) {
    return clientPointToCanvasPoint(event)
  }

  function clickEventToPoint(event: React.MouseEvent<HTMLDivElement>) {
    return clientPointToCanvasPoint(event)
  }

  function pickVisualHotspotAtPoint(
    point: { x: number; y: number },
  ): LayerDemoHotspot | null {
    const currentPage = page
    if (!currentPage) return null
    if (showLoopVideo && loopTrackSet) {
      const frameByObject = new Map<string, LayerDemoVideoTrackFrame>()
      for (const object of loopTrackSet.objects) {
        const tracked = findLoopTrackFrame({
          trackSet: loopTrackSet,
          hotspotId: object.hotspotId,
          ratio: loopRatio,
        })
        if (tracked?.frame) frameByObject.set(object.hotspotId, tracked.frame)
      }
      const object = pickTrackObjectAtPoint({
        point,
        objects: loopTrackSet.objects,
        frameByObject,
        selectedHotspotId,
      })
      if (object) {
        return currentPage.hotspots.find((hotspot) => hotspot.id === object.hotspotId) ?? null
      }
    }
    return pickHotspotAtPoint({
      point,
      hotspots: currentPage.hotspots,
      selectedHotspotId,
    })
  }

  return (
    <div
      ref={canvasRef}
      className="relative aspect-video w-full overflow-hidden rounded-[1.35rem] border border-[#cdeaf6] bg-white shadow-[0_20px_58px_-42px_rgba(14,116,144,0.85)] md:rounded-3xl"
      onClickCapture={(event) => {
        if (!page || activeTransition || isLayerDemoControlTarget(event.target)) {
          return
        }
        if (eventOnlyMode) {
          const hotspot = pickVisualHotspotAtPoint(clickEventToPoint(event))
          if (!hotspot) {
            setHoveredHotspotId(null)
            onCanvasBackgroundClick?.()
            return
          }
          event.preventDefault()
          event.stopPropagation()
          showWordDetail(hotspot)
          return
        }
        if (cleanMode) {
          const hotspot = pickVisualHotspotAtPoint(clickEventToPoint(event))
          if (!hotspot) return
          event.preventDefault()
          event.stopPropagation()
          if (onDrillHotspot) {
            onDrillHotspot(hotspot)
            return
          }
          onSelectHotspot(hotspot)
          return
        }
        if (clickMode !== "drill" || !onDrillHotspot) return
        const hotspot = pickVisualHotspotAtPoint(clickEventToPoint(event))
        if (!hotspot) return
        event.preventDefault()
        event.stopPropagation()
        onDrillHotspot(hotspot)
      }}
      onPointerMove={(event) => {
        if (!page || activeTransition) return
        if (!hoverDetailEnabled && !hoverLabelEnabled) return
        const hotspot = pickVisualHotspotAtPoint(eventToPoint(event))
        if (hotspot) {
          setHoveredHotspotId(hotspot.id)
        } else {
          scheduleHoverClear()
        }
      }}
      onPointerLeave={
        hoverDetailEnabled || hoverLabelEnabled ? scheduleHoverClear : undefined
      }
      onDoubleClick={(event) => {
        if (isLayerDemoControlTarget(event.target)) return
        if (doubleClickToDrill && activeHotspot && onDrillHotspot) {
          event.preventDefault()
          event.stopPropagation()
          onDrillHotspot(activeHotspot)
        }
      }}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !activeHotspot) return
        onSelectHotspot(activeHotspot)
      }}
    >
      {showLoopVideo ? (
        <video
          ref={loopVideoRef}
          key={loopVideoUrl}
          src={loopVideoUrl}
          poster={page.imageUrl}
          muted
          playsInline
          autoPlay
          loop
          className="absolute inset-0 h-full w-full object-fill"
          onError={() => setLoopVideoFailed(true)}
          onTimeUpdate={(event) => {
            const element = event.currentTarget
            const duration = element.duration
            setLoopRatio(
              Number.isFinite(duration) && duration > 0
                ? (element.currentTime % duration) / duration
                : 0,
            )
          }}
        />
      ) : null}
      {motionStatusLabel ? (
        <div className="pointer-events-none absolute left-3 top-3 z-[8] rounded-md border border-background/70 bg-background/78 px-2 py-1 text-[11px] font-medium text-foreground/80 shadow-sm backdrop-blur">
          {motionStatusLabel}
        </div>
      ) : null}
      <img
        src={page.imageUrl}
        alt={page.userPrompt}
        onError={() => setImageFailed(true)}
        className={cn(
          "h-full w-full object-fill",
          showLoopVideo ? "opacity-0" : "",
        )}
      />
      {!cleanMode && !imageFailed && !activeTransition && feedbackHotspot?.mask?.maskUrl ? (
        <img
          src={feedbackHotspot.mask.maskUrl}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-95 mix-blend-multiply drop-shadow-[0_0_8px_rgba(234,88,12,0.42)]"
        />
      ) : null}
      {!cleanMode && !imageFailed && !activeTransition && feedbackHotspot?.mask?.contour?.length ? (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon
            points={feedbackHotspot.mask.contour
              .map((point) => `${point.x},${point.y}`)
              .join(" ")}
            fill="rgba(249,115,22,0.10)"
            stroke="rgba(234,88,12,0.95)"
            strokeWidth="0.004"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ) : null}
      {!imageFailed ? (
        <div className="absolute inset-0">
          {page.hotspots.map((hotspot) => {
            const selected = selectedHotspotId === hotspot.id
            const hovered = hoveredHotspotId === hotspot.id
            const visualFrame = smoothedVisualFrames.get(hotspot.id)
            const hasActiveMask =
              Boolean(activeHotspot?.mask?.maskUrl) && (selected || hovered)
            return (
              <button
                key={hotspot.id}
                type="button"
                aria-label={`查看 ${hotspot.label} 的学习反馈`}
                onClick={() => {
                  if (cleanMode) {
                    if (onDrillHotspot) {
                      onDrillHotspot(hotspot)
                      return
                    }
                    onSelectHotspot(hotspot)
                    return
                  }
                  if (clickMode === "drill" && onDrillHotspot) {
                    onDrillHotspot(hotspot)
                    return
                  }
                  onSelectHotspot(hotspot)
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  if (doubleClickToDrill && onDrillHotspot) onDrillHotspot(hotspot)
                }}
                className={cn(
                  "group absolute rounded-md border bg-primary/0 text-left transition duration-150",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                  cleanMode && "cursor-pointer border-transparent hover:border-transparent",
                  !cleanMode &&
                    !hasActiveMask &&
                    "hover:border-primary/75 hover:bg-primary/15 hover:shadow-[0_0_0_4px_rgba(234,88,12,0.12)]",
                  !cleanMode && selected
                    ? hasActiveMask
                      ? "border-primary/60 bg-transparent"
                      : "border-primary bg-primary/20 shadow-[0_0_0_4px_rgba(234,88,12,0.16)]"
                    : "border-transparent",
                )}
                style={boxStyle(hotspot, visualFrame)}
              >
                {!cleanMode ? (
                  <span
                    className={cn(
                      "pointer-events-none absolute left-1 top-1 hidden max-w-[calc(100%-0.5rem)] truncate rounded-sm bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-sm backdrop-blur-sm",
                      "group-hover:block",
                      selected ? "block" : "",
                    )}
                  >
                    {hotspot.label}
                    {hotspot.mask ? " · mask" : " · bbox"}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}
      {inlineLabelsEnabled && !imageFailed && !activeTransition ? (
        <HotspotInlineLabels
          page={page}
          placements={inlineLabelPlacements}
          selectedHotspotId={selectedHotspotId}
          hoveredHotspotId={hoveredHotspotId}
          onShowDetail={showWordDetail}
          onHoverHotspot={(hotspotId) => {
            setHoveredHotspotId(hotspotId)
          }}
        />
      ) : null}
      {hoverLabelEnabled && !imageFailed && !activeTransition && hoveredHotspot && hoverLabelPlacement ? (
        <HotspotHoverLabelLayer
          hotspot={hoveredHotspot}
          placement={hoverLabelPlacement}
        />
      ) : null}
      {hoverDetailEnabled && !imageFailed && !activeTransition && hoveredHotspot ? (
        <HoverLearningCard
          hotspot={hoveredHotspot}
          canvasElement={canvasRef.current}
          visualFrames={smoothedVisualFrames}
          onShowDetail={() => showWordDetail(hoveredHotspot)}
          onClose={() => setHoveredHotspotId(null)}
          onKeepHover={() => setHoveredHotspotId(hoveredHotspot.id)}
          onReleaseHover={scheduleHoverClear}
        />
      ) : null}
      {cleanMode && !imageFailed && !activeTransition && page.hotspots.length ? (
        eventOnlyMode ? null : (
          <HotspotWordList
            page={page}
            selectedHotspotId={selectedHotspotId}
            hoveredHotspotId={hoveredHotspotId}
            annotationMode={annotationMode}
            expanded={wordListExpanded}
            detailHotspotId={detailHotspotId}
            onAnnotationModeChange={handleAnnotationModeChange}
            onExpandedChange={(expanded) => {
              setWordListExpanded(expanded)
              setHoveredHotspotId(null)
            }}
            onShowDetailHotspot={showWordDetail}
            onDrillHotspot={onDrillHotspot}
            activeDrillHotspotId={activeDrillHotspotId}
            globalInteractionLocked={globalInteractionLocked || Boolean(activeTransition)}
            onEnterList={() => setHoveredHotspotId(null)}
            onClose={closeWordPanel}
            onBackToList={backToWordList}
          />
        )
      ) : null}
      {imageFailed ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-card px-6 text-center text-sm text-muted-foreground">
          图片加载失败，但页面数据已经返回。请检查本地图片路径或存储配置。
        </div>
      ) : null}
      {!imageFailed && page.hotspots.length === 0 ? (
        <div className="absolute inset-x-4 bottom-4 rounded-md border border-border bg-background/92 px-3 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur">
          图片已生成，但自动分层没有得到可用热点。可以换一个更具体的场景重新生成。
        </div>
      ) : null}
      {activeTransition && activeTransitionHotspot && onTransitionEnded && onTransitionCancel ? (
        <LayerDemoTransitionOverlay
          transition={activeTransition}
          trackSet={activeTrackSet ?? undefined}
          sourceHotspot={activeTransitionHotspot}
          selectedHotspotId={selectedHotspotId}
          onHoverHotspot={setHoveredHotspotId}
          onSelectHotspot={onSelectHotspot}
          onEnded={onTransitionEnded}
          onCancel={onTransitionCancel}
        />
      ) : null}
    </div>
  )
}
