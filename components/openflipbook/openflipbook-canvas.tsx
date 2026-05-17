"use client"

import { LayerDemoCanvas } from "@/components/layer-demo/layer-demo-canvas"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookNode,
  OpenFlipbookTransition,
  OpenFlipbookVideoTrackSet,
} from "@/types/openflipbook"

type OpenFlipbookCanvasProps = {
  node: OpenFlipbookNode | null
  selectedHotspotId: string | null
  activeTransition?: OpenFlipbookTransition | null
  activeTransitionHotspot?: OpenFlipbookHotspot | null
  activeTrackSet?: OpenFlipbookVideoTrackSet | null
  hoveredHotspotId?: string | null
  onSelectHotspot: (hotspot: OpenFlipbookHotspot) => void
  onHoverHotspot?: (hotspotId: string | null) => void
  onDrillHotspot?: (hotspot: OpenFlipbookHotspot) => void
  onTransitionEnded?: () => void
  onTransitionCancel?: () => void
}

export function OpenFlipbookCanvas({
  node,
  selectedHotspotId,
  activeTransition,
  activeTransitionHotspot,
  activeTrackSet,
  hoveredHotspotId,
  onSelectHotspot,
  onHoverHotspot,
  onDrillHotspot,
  onTransitionEnded,
  onTransitionCancel,
}: OpenFlipbookCanvasProps) {
  return (
    <LayerDemoCanvas
      page={node}
      selectedHotspotId={selectedHotspotId}
      motionEnabled={Boolean(node?.loopVideoUrl)}
      interactionStyle="clean"
      doubleClickToDrill={false}
      activeTransition={activeTransition}
      activeTransitionHotspot={activeTransitionHotspot}
      activeTrackSet={activeTrackSet}
      hoveredHotspotId={hoveredHotspotId}
      onSelectHotspot={onSelectHotspot}
      onHoverHotspot={onHoverHotspot}
      onDrillHotspot={onDrillHotspot}
      onTransitionEnded={onTransitionEnded}
      onTransitionCancel={onTransitionCancel}
    />
  )
}
