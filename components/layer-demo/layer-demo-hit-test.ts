import type {
  LayerDemoBox,
  LayerDemoHotspot,
  LayerDemoVideoObjectTrack,
  LayerDemoVideoTrackFrame,
} from "@/types/layer-demo"

export type NormalizedPoint = {
  x: number
  y: number
}

export function pointInBox(point: NormalizedPoint, box: LayerDemoBox) {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.w &&
    point.y >= box.y &&
    point.y <= box.y + box.h
  )
}

export function pointInPolygon(
  point: NormalizedPoint,
  polygon: Array<NormalizedPoint>,
) {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const current = polygon[i]
    const previous = polygon[j]
    if (!current || !previous) continue
    const intersects =
      current.y > point.y !== previous.y > point.y &&
      point.x <
        ((previous.x - current.x) * (point.y - current.y)) /
          Math.max(0.000001, previous.y - current.y) +
          current.x
    if (intersects) inside = !inside
  }
  return inside
}

function boxArea(box: LayerDemoBox) {
  return box.w * box.h
}

export function pickHotspotAtPoint(input: {
  point: NormalizedPoint
  hotspots: LayerDemoHotspot[]
  selectedHotspotId?: string | null
}) {
  const candidates = input.hotspots
    .filter((hotspot) => pointInBox(input.point, hotspot.mask?.bbox ?? hotspot.bbox))
    .sort((a, b) => {
      if (a.id === input.selectedHotspotId) return -1
      if (b.id === input.selectedHotspotId) return 1
      const areaDelta = boxArea(a.mask?.bbox ?? a.bbox) - boxArea(b.mask?.bbox ?? b.bbox)
      if (Math.abs(areaDelta) > 0.000001) return areaDelta
      return b.confidence - a.confidence
    })
  return candidates[0] ?? null
}

export function pickTrackObjectAtPoint(input: {
  point: NormalizedPoint
  objects: LayerDemoVideoObjectTrack[]
  frameByObject: Map<string, LayerDemoVideoTrackFrame>
  selectedHotspotId?: string | null
}) {
  return (
    input.objects
      .map((object) => {
        const frame = input.frameByObject.get(object.hotspotId)
        return frame ? { object, frame } : null
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .filter(({ frame }) => {
        if (!frame.visible) return false
        if (frame.contour?.length && pointInPolygon(input.point, frame.contour)) {
          return true
        }
        return pointInBox(input.point, frame.bbox)
      })
      .sort((a, b) => {
        if (a.object.hotspotId === input.selectedHotspotId) return -1
        if (b.object.hotspotId === input.selectedHotspotId) return 1
        const scoreDelta = (b.frame.score ?? 0) - (a.frame.score ?? 0)
        if (Math.abs(scoreDelta) > 0.001) return scoreDelta
        return boxArea(a.frame.bbox) - boxArea(b.frame.bbox)
      })[0]?.object ?? null
  )
}
