"use client"

import { LayerDemoTransitionOverlay } from "@/components/layer-demo/layer-demo-transition-overlay"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookTransition,
  OpenFlipbookVideoTrackSet,
} from "@/types/openflipbook"

type OpenFlipbookTransitionPlayerProps = {
  transition: OpenFlipbookTransition
  trackSet?: OpenFlipbookVideoTrackSet
  sourceHotspot: OpenFlipbookHotspot
  selectedHotspotId: string | null
  onHoverHotspot: (hotspotId: string | null) => void
  onSelectHotspot: (hotspot: OpenFlipbookHotspot) => void
  onEnded: () => void
  onCancel: () => void
}

export function OpenFlipbookTransitionPlayer(props: OpenFlipbookTransitionPlayerProps) {
  return <LayerDemoTransitionOverlay {...props} />
}
