"use client"

import { useEffect, useMemo, useState } from "react"
import { RotateCcw } from "lucide-react"

import { LayerDemoBreadcrumb } from "@/components/layer-demo/layer-demo-breadcrumb"
import { LayerDemoCanvas } from "@/components/layer-demo/layer-demo-canvas"
import {
  getLayerDemoBreadcrumb,
  prepareLayerDemoShowcaseData,
  resetLayerDemoShowcaseSession,
} from "@/components/layer-demo/layer-demo-showcase-session"
import { Button } from "@/components/ui/button"
import type { LayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

export function LayerDemoShowcaseWorkbench({
  data,
}: {
  data: LayerDemoShowcaseData
}) {
  const preparedData = useMemo(() => prepareLayerDemoShowcaseData(data), [data])
  const [session, setSession] = useState<LayerDemoFlipbookSession>(() =>
    resetLayerDemoShowcaseSession(preparedData),
  )
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null)
  const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null)
  const [activeTransitionId, setActiveTransitionId] = useState<string | null>(null)
  const [activeTransitionHotspotId, setActiveTransitionHotspotId] = useState<string | null>(null)

  const currentNode = useMemo(
    () => session.nodes[session.currentNodeId] ?? null,
    [session.currentNodeId, session.nodes],
  )
  const activeTransition: LayerDemoTransition | null = useMemo(() => {
    if (!activeTransitionId) return null
    return session.transitions[activeTransitionId] ?? null
  }, [activeTransitionId, session.transitions])
  const activeTrackSet: LayerDemoVideoTrackSet | null = useMemo(() => {
    if (!activeTransitionId) return null
    return session.tracks[activeTransitionId] ?? null
  }, [activeTransitionId, session.tracks])
  const activeTransitionHotspot = useMemo(() => {
    if (!currentNode || !activeTransitionHotspotId) return null
    return currentNode.hotspots.find((hotspot) => hotspot.id === activeTransitionHotspotId) ?? null
  }, [activeTransitionHotspotId, currentNode])
  const breadcrumbs = useMemo(
    () => getLayerDemoBreadcrumb(session.nodes, session.currentNodeId),
    [session.currentNodeId, session.nodes],
  )

  useEffect(() => {
    setSession(resetLayerDemoShowcaseSession(preparedData))
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
  }, [preparedData])

  function reset() {
    setSession(resetLayerDemoShowcaseSession(preparedData))
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
  }

  function handleSelectHotspot(hotspot: LayerDemoHotspot) {
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
  }

  function handleDrillHotspot(hotspot: LayerDemoHotspot) {
    const childNodeId = hotspot.drill?.childNodeId
    const transitionId = hotspot.drill?.transitionId ?? preparedData.showcaseTransitionId
    const transition = session.transitions[transitionId]
    if (!childNodeId || !session.nodes[childNodeId] || !transition) {
      setSelectedHotspotId(hotspot.id)
      return
    }
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
    if (transition.status === "ready" && transition.videoUrl) {
      setActiveTransitionHotspotId(hotspot.id)
      setActiveTransitionId(transitionId)
      return
    }
    const childNode = session.nodes[childNodeId]
    setSession({
      ...session,
      currentNodeId: childNode.id,
      history: session.history.includes(childNode.id)
        ? session.history
        : [...session.history, childNode.id],
      activeTransitionId: undefined,
    })
    setSelectedHotspotId(null)
    setActiveTransitionHotspotId(null)
    setActiveTransitionId(null)
  }

  function finishTransition() {
    if (!activeTransition) return
    const childNode = session.nodes[activeTransition.toNodeId]
    if (!childNode) {
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      return
    }
    setSession({
      ...session,
      currentNodeId: childNode.id,
      history: session.history.includes(childNode.id)
        ? session.history
        : [...session.history, childNode.id],
      activeTransitionId: undefined,
    })
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
  }

  function cancelTransition() {
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setHoveredHotspotId(null)
  }

  function navigateNode(nodeId: string) {
    const node = session.nodes[nodeId]
    if (!node) return
    setSession({
      ...session,
      currentNodeId: nodeId,
      history: getLayerDemoBreadcrumb(session.nodes, nodeId).map((item) => item.id),
      activeTransitionId: undefined,
    })
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LayerDemoBreadcrumb
          nodes={breadcrumbs}
          currentNodeId={session.currentNodeId}
          disabled={Boolean(activeTransition)}
          onNavigate={navigateNode}
        />
        <Button type="button" variant="secondary" onClick={reset}>
          <RotateCcw className="h-4 w-4" />
          重置
        </Button>
      </div>

      <div className="min-w-0">
        <LayerDemoCanvas
          page={currentNode}
          selectedHotspotId={selectedHotspotId}
          motionEnabled
          clickMode="drill"
          interactionStyle="clean"
          doubleClickToDrill={false}
          activeTransition={activeTransition}
          activeTransitionHotspot={activeTransitionHotspot}
          activeTrackSet={activeTrackSet}
          hoveredHotspotId={hoveredHotspotId}
          onSelectHotspot={handleSelectHotspot}
          onHoverHotspot={setHoveredHotspotId}
          onDrillHotspot={handleDrillHotspot}
          onTransitionEnded={finishTransition}
          onTransitionCancel={cancelTransition}
        />
      </div>
    </section>
  )
}
