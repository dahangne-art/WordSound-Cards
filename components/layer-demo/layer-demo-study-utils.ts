import type {
  LayerDemoHotspot,
  LayerDemoNode,
} from "@/types/layer-demo"

export type LayerDemoStudyAnnotationMode = "off" | "labels" | "detail"

export type LayerDemoStudyLabelDensity = "desktop" | "mobile" | "mobile-rotated"

export function getNextLayerDemoStudyAnnotationMode(
  mode: LayerDemoStudyAnnotationMode,
): LayerDemoStudyAnnotationMode {
  if (mode === "labels") return "detail"
  if (mode === "detail") return "off"
  return "labels"
}

export type LayerDemoDrillAccessState =
  | "ready"
  | "owner-can-generate"
  | "visitor-missing"
  | "busy"

export type LayerDemoHotspotDisplay = {
  enName: string
  zhName: string
  phonetic?: string
  pronunciationText: string
  sentence: string
  translation: string
}

export type LayerDemoHotspotBoxPercent = {
  left: number
  top: number
  width: number
  height: number
  centerX: number
  centerY: number
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function normalizeText(value: string | undefined) {
  return value?.normalize("NFKC").replace(/\s+/g, " ").trim() ?? ""
}

export function getLayerDemoHotspotDisplay(
  hotspot: LayerDemoHotspot,
): LayerDemoHotspotDisplay {
  const overlay = hotspot.learningOverlay
  const enName = normalizeText(overlay?.enName) || normalizeText(hotspot.label)
  const zhName = normalizeText(overlay?.zhName) || normalizeText(hotspot.zhLabel)
  const normalizedName = enName.toLowerCase()
  const vocabulary = hotspot.detail?.vocabulary ?? []
  const matchedVocabulary =
    vocabulary.find((item) => item.word.toLowerCase() === normalizedName) ??
    vocabulary.find((item) => normalizedName.includes(item.word.toLowerCase())) ??
    vocabulary[0]
  const pronunciationText =
    normalizeText(overlay?.pronunciationText) ||
    normalizeText(hotspot.pronunciationText) ||
    enName
  const sentence =
    normalizeText(overlay?.simpleEnglishSentence) ||
    normalizeText(hotspot.sentence) ||
    pronunciationText
  const translation =
    normalizeText(overlay?.chineseTranslation) ||
    normalizeText(hotspot.zh) ||
    zhName

  return {
    enName,
    zhName,
    phonetic: matchedVocabulary?.phonetic,
    pronunciationText,
    sentence,
    translation,
  }
}

export function collectLayerDemoHotspotAudioTexts(
  hotspots: LayerDemoHotspot[],
) {
  const texts: string[] = []
  for (const hotspot of hotspots) {
    const display = getLayerDemoHotspotDisplay(hotspot)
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

  return Array.from(
    new Map(
      texts
        .map((text) => normalizeText(text))
        .filter(Boolean)
        .map((text) => [text.toLowerCase(), text]),
    ).values(),
  )
}

export function isLayerDemoHotspotDrillBusy(hotspot: LayerDemoHotspot) {
  return (
    hotspot.drill?.state === "queued" ||
    hotspot.drill?.state === "generating" ||
    hotspot.drill?.state === "generating_child" ||
    hotspot.drill?.state === "generating_transition" ||
    hotspot.drill?.state === "tracking_transition"
  )
}

export function getLayerDemoHotspotDrillButtonLabel(input: {
  hotspot: LayerDemoHotspot
  hasChildNode?: boolean
  drillCostText: string
}) {
  const { hotspot, hasChildNode, drillCostText } = input
  if (hotspot.drill?.state === "queued") return "细节页排队中"
  if (
    hotspot.drill?.state === "generating" ||
    hotspot.drill?.state === "generating_child"
  ) {
    return "细节页生成中"
  }
  if (hotspot.drill?.state === "generating_transition") return "转场生成中"
  if (hotspot.drill?.state === "tracking_transition") return "轮廓准备中"
  if (hasChildNode || hotspot.drill?.childNodeId) return "进入细节页"
  if (hotspot.drill?.state === "failed") return `重新生成细节图 · ${drillCostText}`
  return `生成细节图 · ${drillCostText}`
}

export function getLayerDemoHotspotDrillAccessState(input: {
  hotspot: LayerDemoHotspot
  node: LayerDemoNode
  hasChildNode?: boolean
  canGenerate: boolean
}): LayerDemoDrillAccessState {
  const { hotspot, node, canGenerate } = input
  const hasChildNode =
    input.hasChildNode ??
    Boolean(
      hotspot.drill?.childNodeId &&
        node.childNodeIds.includes(hotspot.drill.childNodeId),
    )

  if (isLayerDemoHotspotDrillBusy(hotspot)) return "busy"
  if (hasChildNode) return "ready"
  if (canGenerate) return "owner-can-generate"
  return "visitor-missing"
}

export function getLayerDemoHotspotDrillActionLabel(input: {
  hotspot: LayerDemoHotspot
  node: LayerDemoNode
  drillCostText: string
  accessState: LayerDemoDrillAccessState
  hasChildNode?: boolean
}) {
  const { hotspot, node, drillCostText, accessState } = input
  const hasChildNode =
    input.hasChildNode ??
    Boolean(
      hotspot.drill?.childNodeId &&
        node.childNodeIds.includes(hotspot.drill.childNodeId),
    )

  if (accessState === "busy") {
    return getLayerDemoHotspotDrillButtonLabel({
      hotspot,
      hasChildNode,
      drillCostText,
    })
  }
  if (accessState === "ready") return "查看细节页"
  if (accessState === "visitor-missing") return "暂无细节页"
  return getLayerDemoHotspotDrillButtonLabel({
    hotspot,
    hasChildNode,
    drillCostText,
  })
}

export function getLayerDemoCompactHotspotLabel(input: {
  label: string
  density: LayerDemoStudyLabelDensity
}) {
  const label = normalizeText(input.label)
  if (input.density === "desktop" || label.length <= 13) return label

  const words = label.split(" ")
  if (words.length > 1) {
    let result = ""
    for (const word of words) {
      const next = result ? `${result} ${word}` : word
      if (next.length > 14) break
      result = next
    }
    if (result && result !== label) return `${result}...`
  }

  return `${label.slice(0, 12).trimEnd()}...`
}

export function getLayerDemoStudyUrl(input: {
  sessionId: string
  nodeId: string
}) {
  return `/layer-demo/study?sessionId=${encodeURIComponent(
    input.sessionId,
  )}&nodeId=${encodeURIComponent(input.nodeId)}`
}

export function getLayerDemoShowcaseStudyUrl(input: {
  nodeId: string
  sample?: string
}) {
  return `/layer-demo/study?sample=${encodeURIComponent(
    input.sample ?? "security-tray",
  )}&nodeId=${encodeURIComponent(input.nodeId)}`
}

export function getLayerDemoHotspotBoxPercent(
  hotspot: LayerDemoHotspot,
  node: LayerDemoNode,
): LayerDemoHotspotBoxPercent {
  const box = hotspot.mask?.bbox ?? hotspot.bbox
  const normalized =
    Math.max(Math.abs(box.x), Math.abs(box.y), Math.abs(box.w), Math.abs(box.h)) <=
    1.5
  const imageWidth = node.imageWidth > 0 ? node.imageWidth : 1
  const imageHeight = node.imageHeight > 0 ? node.imageHeight : 1
  const left = normalized ? box.x * 100 : (box.x / imageWidth) * 100
  const top = normalized ? box.y * 100 : (box.y / imageHeight) * 100
  const width = normalized ? box.w * 100 : (box.w / imageWidth) * 100
  const height = normalized ? box.h * 100 : (box.h / imageHeight) * 100

  return {
    left: clampPercent(left),
    top: clampPercent(top),
    width: clampPercent(width),
    height: clampPercent(height),
    centerX: clampPercent(left + width / 2),
    centerY: clampPercent(top + height / 2),
  }
}
