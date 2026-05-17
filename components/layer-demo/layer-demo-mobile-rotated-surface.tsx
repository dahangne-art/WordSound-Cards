"use client"

import { LayerDemoStudyChrome } from "@/components/layer-demo/layer-demo-study-chrome"
import { LayerDemoStudyControls } from "@/components/layer-demo/layer-demo-study-controls"
import { LayerDemoStudyImage } from "@/components/layer-demo/layer-demo-study-image"
import { LayerDemoStudyWordList } from "@/components/layer-demo/layer-demo-study-word-list"
import type {
  LayerDemoStudyAnnotationMode,
} from "@/components/layer-demo/layer-demo-study-utils"
import type { LayerDemoStudyViewport } from "@/components/layer-demo/use-layer-demo-study-viewport"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
} from "@/types/layer-demo"

type LayerDemoMobileRotatedSurfaceProps = {
  viewport: LayerDemoStudyViewport
  session?: LayerDemoFlipbookSession
  node: LayerDemoNode
  title: string
  parentTitle?: string
  canGoBack?: boolean
  activeHotspotId?: string | null
  expandedHotspotId?: string | null
  activeDrillHotspotId?: string | null
  activeTransitionHotspotId?: string | null
  wordListOpen: boolean
  annotationMode: LayerDemoStudyAnnotationMode
  drillCostText: string
  transitionCostText: string
  canGenerate: boolean
  globalInteractionLocked?: boolean
  onBack?: () => void
  onToggleWordList: () => void
  onToggleRotatedStudyView: () => void
  onAnnotationModeChange: (mode: LayerDemoStudyAnnotationMode) => void
  onHotspotClick: (hotspot: LayerDemoHotspot) => void
  onWordClick: (hotspot: LayerDemoHotspot) => void
  onToggleExpand: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot: (hotspot: LayerDemoHotspot) => void
  onGenerateTransition: (hotspot: LayerDemoHotspot) => void
  onPlayText: (text: string) => void
  onCloseWordList: () => void
}

export function LayerDemoMobileRotatedSurface({
  viewport,
  session,
  node,
  title,
  parentTitle,
  canGoBack,
  activeHotspotId,
  expandedHotspotId,
  activeDrillHotspotId,
  activeTransitionHotspotId,
  wordListOpen,
  annotationMode,
  drillCostText,
  transitionCostText,
  canGenerate,
  globalInteractionLocked,
  onBack,
  onToggleWordList,
  onToggleRotatedStudyView,
  onAnnotationModeChange,
  onHotspotClick,
  onWordClick,
  onToggleExpand,
  onDrillHotspot,
  onGenerateTransition,
  onPlayText,
  onCloseWordList,
}: LayerDemoMobileRotatedSurfaceProps) {
  const surfaceWidth = Math.max(1, viewport.height || 844)
  const surfaceHeight = Math.max(1, viewport.width || 390)
  const wordListWidth = Math.min(320, Math.max(252, surfaceWidth * 0.36))
  const chromeWidth = Math.min(300, Math.max(228, surfaceWidth - 500))

  return (
    <section className="absolute inset-0 overflow-hidden bg-[#e7f3f8]">
      <div
        data-rotated-study-surface="true"
        className="absolute left-1/2 top-1/2 overflow-hidden bg-[#e7f3f8]"
        style={{
          width: surfaceWidth,
          height: surfaceHeight,
          transform: "translate(-50%, -50%) rotate(90deg)",
          transformOrigin: "center center",
        }}
      >
        <LayerDemoStudyImage
          node={node}
          activeHotspotId={activeHotspotId}
          activeDrillHotspotId={activeDrillHotspotId}
          annotationMode={annotationMode}
          labelDensity="mobile-rotated"
          onHotspotClick={onHotspotClick}
          onLabelClick={onWordClick}
        />

        <LayerDemoStudyChrome
          title={title}
          parentTitle={parentTitle}
          canGoBack={canGoBack}
          busy={Boolean(activeDrillHotspotId)}
          variant="rotated"
          className="absolute left-3 top-2.5 z-40"
          style={{ width: chromeWidth }}
          onBack={onBack}
        />

        <LayerDemoStudyControls
          annotationMode={annotationMode}
          wordListOpen={wordListOpen}
          rotatedStudyView
          variant="rotated"
          className="absolute bottom-3 right-3 z-40 max-w-[calc(100%-1.5rem)] justify-end"
          onAnnotationModeChange={onAnnotationModeChange}
          onToggleWordList={onToggleWordList}
          onToggleRotatedStudyView={onToggleRotatedStudyView}
        />

        {wordListOpen ? (
          <aside
            data-study-word-list="true"
            className="absolute bottom-3 right-3 top-16 z-50 min-h-0 overflow-hidden"
            style={{ width: wordListWidth }}
          >
            <LayerDemoStudyWordList
              session={session}
              node={node}
              activeHotspotId={activeHotspotId}
              expandedHotspotId={expandedHotspotId}
              activeDrillHotspotId={activeDrillHotspotId}
              activeTransitionHotspotId={activeTransitionHotspotId}
              drillCostText={drillCostText}
              transitionCostText={transitionCostText}
              globalInteractionLocked={globalInteractionLocked}
              canGenerate={canGenerate}
              variant="rotated"
              onWordClick={onWordClick}
              onToggleExpand={onToggleExpand}
              onDrillHotspot={onDrillHotspot}
              onGenerateTransition={onGenerateTransition}
              onPlayText={onPlayText}
              onClose={onCloseWordList}
            />
          </aside>
        ) : null}
      </div>
    </section>
  )
}
