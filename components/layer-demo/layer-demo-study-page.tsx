"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { LayerDemoMobileRotatedSurface } from "@/components/layer-demo/layer-demo-mobile-rotated-surface"
import { LayerDemoStudyChrome } from "@/components/layer-demo/layer-demo-study-chrome"
import { LayerDemoStudyControls } from "@/components/layer-demo/layer-demo-study-controls"
import { LayerDemoStudyImage } from "@/components/layer-demo/layer-demo-study-image"
import { LayerDemoTransitionOverlay } from "@/components/layer-demo/layer-demo-transition-overlay"
import {
  collectLayerDemoHotspotAudioTexts,
  getLayerDemoHotspotDisplay,
  getLayerDemoShowcaseStudyUrl,
  getLayerDemoStudyUrl,
  isLayerDemoHotspotDrillBusy,
  type LayerDemoStudyAnnotationMode,
} from "@/components/layer-demo/layer-demo-study-utils"
import { LayerDemoStudyWordList } from "@/components/layer-demo/layer-demo-study-word-list"
import { useLayerDemoStudyViewport } from "@/components/layer-demo/use-layer-demo-study-viewport"
import {
  playOpenFlipbookAudio,
  preloadOpenFlipbookAudio,
} from "@/components/openflipbook/openflipbook-audio"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/lib/pricing"
import { cn } from "@/lib/utils"
import type {
  LayerDemoDrillResponse,
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoRegenerateResponse,
  LayerDemoTaskStatusResponse,
} from "@/types/layer-demo"

type ApiEnvelope<T> = T & {
  success?: boolean
  message?: string
  error?: string
}

type LayerDemoStudyPageProps = {
  session: LayerDemoFlipbookSession
  initialNodeId: string
  isShowcase?: boolean
}

type NavigateToNodeOptions = {
  preserveRotatedView?: boolean
}

type DrillHotspotOptions = NavigateToNodeOptions & {
  preferTransition?: boolean
}

type ActiveStudyTransition = {
  transitionId: string
  sourceNodeId: string
  sourceHotspotId: string
  nextNodeId: string
  nextSession: LayerDemoFlipbookSession
  preserveRotatedView: boolean
}

const DRILL_POLL_INTERVAL_MS = 2500
const DRILL_POLL_MAX_DURATION_MS = 8 * 60 * 1000

function isUnauthorizedResponse(response: Response, data: ApiEnvelope<unknown>) {
  const message = data.error || data.message || ""
  return response.status === 401 || message.includes("请先登录")
}

function nodeTitle(session: LayerDemoFlipbookSession, nodeId: string) {
  return session.nodes[nodeId]?.title || session.nodes[nodeId]?.userPrompt || "学习页"
}

export function LayerDemoStudyPage({
  session,
  initialNodeId,
  isShowcase = false,
}: LayerDemoStudyPageProps) {
  const router = useRouter()
  const { refreshAccount } = useAuth()
  const viewport = useLayerDemoStudyViewport()
  const [sessionState, setSessionState] =
    useState<LayerDemoFlipbookSession>(session)
  const [currentNodeId, setCurrentNodeId] = useState(initialNodeId)
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)
  const [expandedHotspotId, setExpandedHotspotId] = useState<string | null>(null)
  const [activeDrillHotspotId, setActiveDrillHotspotId] =
    useState<string | null>(null)
  const [activeDrillJobId, setActiveDrillJobId] = useState<string | null>(null)
  const [activeTransitionHotspotId, setActiveTransitionHotspotId] =
    useState<string | null>(null)
  const [activeTransitionJobId, setActiveTransitionJobId] = useState<string | null>(
    null,
  )
  const [activeStudyTransition, setActiveStudyTransition] =
    useState<ActiveStudyTransition | null>(null)
  const [wordListOpen, setWordListOpen] = useState(false)
  const [rotatedStudyView, setRotatedStudyView] = useState(false)
  const [annotationMode, setAnnotationMode] =
    useState<LayerDemoStudyAnnotationMode>("labels")
  const [error, setError] = useState("")
  const pollStartedAtRef = useRef<number | null>(null)
  const userToggledWordListRef = useRef(false)
  const activeDrillOptionsRef = useRef<DrillHotspotOptions>({})
  const activeAudioTimerRef = useRef<number | null>(null)

  const node = sessionState.nodes[currentNodeId] ?? null
  const activeHotspot = useMemo(
    () =>
      node?.hotspots.find((hotspot) => hotspot.id === activeHotspotId) ?? null,
    [activeHotspotId, node],
  )
  const activeStudyTransitionData = activeStudyTransition
    ? activeStudyTransition.nextSession.transitions[activeStudyTransition.transitionId] ??
      sessionState.transitions[activeStudyTransition.transitionId] ??
      null
    : null
  const activeStudyTransitionTrackSet = activeStudyTransition
    ? activeStudyTransition.nextSession.tracks[activeStudyTransition.transitionId] ??
      sessionState.tracks[activeStudyTransition.transitionId] ??
      undefined
    : undefined
  const activeStudyTransitionSourceHotspot = activeStudyTransition
    ? activeStudyTransition.nextSession.nodes[
        activeStudyTransition.sourceNodeId
      ]?.hotspots.find(
        (hotspot) => hotspot.id === activeStudyTransition.sourceHotspotId,
      ) ??
      sessionState.nodes[activeStudyTransition.sourceNodeId]?.hotspots.find(
        (hotspot) => hotspot.id === activeStudyTransition.sourceHotspotId,
      ) ??
      null
    : null
  const drillCostText = `${LAYER_DEMO_IMAGE_COST_CREDITS}积分`
  const transitionCostText = `${LAYER_DEMO_VIDEO_COST_CREDITS}积分`
  const canGenerate = !isShowcase
  const title = nodeTitle(sessionState, currentNodeId)
  const parentNode = node?.parentId ? sessionState.nodes[node.parentId] ?? null : null
  const parentTitle = parentNode ? nodeTitle(sessionState, parentNode.id) : undefined
  const canGoBack = Boolean(parentNode)
  const returnHref = isShowcase
    ? "/layer-demo"
    : `/layer-demo?sessionId=${encodeURIComponent(sessionState.id)}`

  useEffect(() => {
    if (!viewport.ready || userToggledWordListRef.current) return
    setWordListOpen(!viewport.isMobile)
  }, [viewport.isMobile, viewport.ready])

  useEffect(() => {
    if (!node?.hotspots.length) return
    preloadOpenFlipbookAudio(collectLayerDemoHotspotAudioTexts(node.hotspots))
  }, [node?.id, node?.hotspots])

  useEffect(() => {
    return () => {
      if (activeAudioTimerRef.current) {
        window.clearTimeout(activeAudioTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!activeDrillJobId || !activeDrillHotspotId) return undefined
    let cancelled = false
    pollStartedAtRef.current = Date.now()

    async function poll() {
      if (cancelled || !activeDrillJobId || !activeDrillHotspotId) return
      if (
        pollStartedAtRef.current &&
        Date.now() - pollStartedAtRef.current > DRILL_POLL_MAX_DURATION_MS
      ) {
        setError("细节页生成时间过长，请稍后回到本页查看。")
        setActiveDrillJobId(null)
        setActiveDrillHotspotId(null)
        return
      }

      try {
        const response = await fetch(
          `/api/layer-demo/task/status?sessionId=${encodeURIComponent(
            sessionState.id,
          )}&jobId=${encodeURIComponent(activeDrillJobId)}`,
        )
        const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
          LayerDemoTaskStatusResponse
        >
        if (cancelled) return
        if (!response.ok) {
          if (isUnauthorizedResponse(response, data)) {
            setError("请先登录后继续生成细节页。")
            setActiveDrillJobId(null)
            setActiveDrillHotspotId(null)
            return
          }
          throw new Error(data.error || data.message || "细节页状态读取失败")
        }

        if (data.session) {
          setSessionState(data.session)
        }

        if (data.job?.status === "failed") {
          setError(data.job.error?.message || "细节页生成失败，可以稍后重试。")
          setActiveDrillJobId(null)
          setActiveDrillHotspotId(null)
          return
        }

        if (data.session && data.node?.imageUrl) {
          const childNodeId = data.node.id
          setError("")
          setActiveDrillJobId(null)
          setActiveDrillHotspotId(null)
          navigateToNode(childNodeId, data.session, {
            preserveRotatedView: activeDrillOptionsRef.current.preserveRotatedView,
          })
          void refreshAccount().catch(() => undefined)
          return
        }
      } catch (pollError) {
        if (cancelled) return
        setError(
          pollError instanceof Error
            ? pollError.message
            : "细节页状态读取失败",
        )
        setActiveDrillJobId(null)
        setActiveDrillHotspotId(null)
        return
      }

      if (!cancelled) {
        window.setTimeout(poll, DRILL_POLL_INTERVAL_MS)
      }
    }

    const timer = window.setTimeout(poll, DRILL_POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    activeDrillHotspotId,
    activeDrillJobId,
    refreshAccount,
    router,
    sessionState.id,
  ])

  useEffect(() => {
    if (!activeTransitionJobId || !activeTransitionHotspotId) return undefined
    let cancelled = false
    const startedAt = Date.now()

    async function pollTransition() {
      if (cancelled || !activeTransitionJobId) return
      if (Date.now() - startedAt > DRILL_POLL_MAX_DURATION_MS) {
        setError("转场视频生成时间过长，请稍后回到本页查看。")
        setActiveTransitionJobId(null)
        setActiveTransitionHotspotId(null)
        return
      }

      try {
        const response = await fetch(
          `/api/layer-demo/task/status?sessionId=${encodeURIComponent(
            sessionState.id,
          )}&jobId=${encodeURIComponent(activeTransitionJobId)}`,
        )
        const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
          LayerDemoTaskStatusResponse
        >
        if (cancelled) return
        if (!response.ok) {
          if (isUnauthorizedResponse(response, data)) {
            setError("请先登录后继续生成转场视频。")
            setActiveTransitionJobId(null)
            setActiveTransitionHotspotId(null)
            return
          }
          throw new Error(data.error || data.message || "转场视频状态读取失败")
        }

        if (data.session) setSessionState(data.session)

        if (data.job?.status === "failed") {
          setError(data.job.error?.message || "转场视频生成失败，可以稍后重试。")
          setActiveTransitionJobId(null)
          setActiveTransitionHotspotId(null)
          return
        }

        if (data.transition?.status === "ready" || data.job?.status === "ready") {
          setError("")
          setActiveTransitionJobId(null)
          setActiveTransitionHotspotId(null)
          void refreshAccount().catch(() => undefined)
          return
        }
      } catch (pollError) {
        if (cancelled) return
        setError(
          pollError instanceof Error
            ? pollError.message
            : "转场视频状态读取失败",
        )
        setActiveTransitionJobId(null)
        setActiveTransitionHotspotId(null)
        return
      }

      if (!cancelled) {
        window.setTimeout(pollTransition, DRILL_POLL_INTERVAL_MS)
      }
    }

    const timer = window.setTimeout(pollTransition, DRILL_POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    activeTransitionHotspotId,
    activeTransitionJobId,
    refreshAccount,
    sessionState.id,
  ])

  function scrollWordRowIntoView(hotspotId: string) {
    window.setTimeout(() => {
      document
        .querySelector(`[data-layer-demo-study-word-id="${CSS.escape(hotspotId)}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    }, 40)
  }

  function handleFocusWordList() {
    userToggledWordListRef.current = true
    setWordListOpen(true)
    const targetHotspotId = activeHotspotId ?? node?.hotspots[0]?.id
    if (targetHotspotId) {
      scrollWordRowIntoView(targetHotspotId)
    }
    document
      .querySelector<HTMLElement>("[data-study-word-list='true']")
      ?.focus({ preventScroll: true })
  }

  function clearAudioActiveTimer() {
    if (!activeAudioTimerRef.current) return
    window.clearTimeout(activeAudioTimerRef.current)
    activeAudioTimerRef.current = null
  }

  function setTemporaryActiveHotspot(hotspotId: string) {
    clearAudioActiveTimer()
    activeAudioTimerRef.current = window.setTimeout(() => {
      setActiveHotspotId((current) => (current === hotspotId ? null : current))
      activeAudioTimerRef.current = null
    }, 1800)
  }

  function playHotspot(hotspot: LayerDemoHotspot) {
    const display = getLayerDemoHotspotDisplay(hotspot)
    return playOpenFlipbookAudio(display.pronunciationText)
  }

  function handleExplainHotspot(hotspot: LayerDemoHotspot) {
    setActiveHotspotId(hotspot.id)
    setExpandedHotspotId(hotspot.id)
    userToggledWordListRef.current = true
    setWordListOpen(true)
    setError("")
    playHotspot(hotspot)
    scrollWordRowIntoView(hotspot.id)
  }

  function handleEnterHotspotDetail(hotspot: LayerDemoHotspot) {
    clearAudioActiveTimer()
    setActiveHotspotId(hotspot.id)
    setExpandedHotspotId(null)
    setError("")
    playHotspot(hotspot)
    void handleDrillHotspot(hotspot, {
      preserveRotatedView: rotatedStudyView,
      preferTransition: true,
    })
  }

  function handleHotspotClick(hotspot: LayerDemoHotspot) {
    if (annotationMode === "detail") {
      handleExplainHotspot(hotspot)
      return
    }
    handleEnterHotspotDetail(hotspot)
  }

  function handleWordClick(hotspot: LayerDemoHotspot) {
    setActiveHotspotId(hotspot.id)
    setError("")
    const playbackStarted = playHotspot(hotspot)
    if (!playbackStarted) {
      setActiveHotspotId(null)
      return
    }
    setTemporaryActiveHotspot(hotspot.id)
  }

  function navigateToNode(
    nextNodeId: string,
    nextSession = sessionState,
    options: NavigateToNodeOptions = {},
  ) {
    if (!nextSession.nodes[nextNodeId]) return
    const preserveRotatedView =
      viewport.isMobile && Boolean(options.preserveRotatedView)
    setSessionState(nextSession)
    setCurrentNodeId(nextNodeId)
    clearAudioActiveTimer()
    setActiveHotspotId(null)
    setExpandedHotspotId(null)
    setError("")
    setActiveStudyTransition(null)
    userToggledWordListRef.current = false
    setWordListOpen(viewport.isMobile ? false : true)
    setRotatedStudyView(preserveRotatedView)
    router.push(
      isShowcase
        ? getLayerDemoShowcaseStudyUrl({ nodeId: nextNodeId })
        : getLayerDemoStudyUrl({
            sessionId: nextSession.id,
            nodeId: nextNodeId,
          }),
      { scroll: false },
    )
  }

  function navigateToParentNode() {
    if (!parentNode) return
    navigateToNode(parentNode.id, sessionState, {
      preserveRotatedView: rotatedStudyView,
    })
  }

  function maybePlayTransitionToNode(input: {
    hotspot: LayerDemoHotspot
    nextNodeId: string
    nextSession: LayerDemoFlipbookSession
    preserveRotatedView: boolean
  }) {
    if (!node) return false
    const transitionId = input.hotspot.drill?.transitionId
    const transition = transitionId
      ? input.nextSession.transitions[transitionId] ??
        sessionState.transitions[transitionId]
      : null

    if (transition?.status !== "ready" || !transition.videoUrl) return false

    setActiveStudyTransition({
      transitionId: transition.id,
      sourceNodeId: node.id,
      sourceHotspotId: input.hotspot.id,
      nextNodeId: input.nextNodeId,
      nextSession: input.nextSession,
      preserveRotatedView: input.preserveRotatedView,
    })
    setWordListOpen(false)
    setExpandedHotspotId(null)
    setError("")
    return true
  }

  function finishStudyTransition() {
    if (!activeStudyTransition) return
    const transition = activeStudyTransition
    setActiveStudyTransition(null)
    navigateToNode(transition.nextNodeId, transition.nextSession, {
      preserveRotatedView: transition.preserveRotatedView,
    })
  }

  function cancelStudyTransition() {
    setActiveStudyTransition(null)
  }

  async function handleDrillHotspot(
    hotspot: LayerDemoHotspot,
    options: DrillHotspotOptions = {},
  ) {
    if (!node) return
    activeDrillOptionsRef.current = options
    const childNodeId = hotspot.drill?.childNodeId
    if (childNodeId && sessionState.nodes[childNodeId]) {
      const preserveRotatedView = Boolean(options.preserveRotatedView)
      if (
        options.preferTransition &&
        maybePlayTransitionToNode({
          hotspot,
          nextNodeId: childNodeId,
          nextSession: sessionState,
          preserveRotatedView,
        })
      ) {
        return
      }
      navigateToNode(childNodeId, sessionState, { preserveRotatedView })
      return
    }
    if (isLayerDemoHotspotDrillBusy(hotspot) || activeDrillHotspotId) return
    if (isShowcase) {
      setError("这个词还没有细节页，可以换一个更具体的物品。")
      return
    }

    setActiveHotspotId(hotspot.id)
    setExpandedHotspotId(hotspot.id)
    setActiveDrillHotspotId(hotspot.id)
    setError("")

    try {
      const response = await fetch("/api/layer-demo/drill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: sessionState.id,
          parentNodeId: node.id,
          hotspotId: hotspot.id,
          options: {
            generateTransition: false,
            trackTransition: false,
            generateLoopVideo: false,
          },
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        LayerDemoDrillResponse
      >

      if (!response.ok) {
        if (isUnauthorizedResponse(response, data)) {
          router.push("/login?next=/layer-demo")
          return
        }
        throw new Error(data.error || data.message || "细节页任务创建失败")
      }
      if (!data.session) {
        throw new Error("接口未返回学习页数据")
      }

      setSessionState(data.session)
      void refreshAccount().catch(() => undefined)

      if (data.childNode?.imageUrl) {
        setActiveDrillHotspotId(null)
        navigateToNode(data.childNode.id, data.session, {
          preserveRotatedView: options.preserveRotatedView,
        })
        return
      }

      const nextChildNodeId =
        data.childNode?.id ??
        data.session.nodes[node.id]?.hotspots.find((item) => item.id === hotspot.id)
          ?.drill?.childNodeId
      if (nextChildNodeId && data.session.nodes[nextChildNodeId]?.imageUrl) {
        setActiveDrillHotspotId(null)
        navigateToNode(nextChildNodeId, data.session, {
          preserveRotatedView: options.preserveRotatedView,
        })
        return
      }

      const jobId = data.childJobId ?? data.jobs?.childJobId ?? data.job?.id
      if (!jobId) {
        throw new Error("接口未返回细节页任务 ID")
      }
      setActiveDrillJobId(jobId)
    } catch (drillError) {
      setError(
        drillError instanceof Error ? drillError.message : "细节页任务创建失败",
      )
      setActiveDrillHotspotId(null)
      setActiveDrillJobId(null)
    }
  }

  async function handleGenerateTransition(hotspot: LayerDemoHotspot) {
    if (!node) return
    const childNodeId = hotspot.drill?.childNodeId
    if (!childNodeId || !sessionState.nodes[childNodeId]) {
      setError("请先生成细节图，再生成转场视频。")
      return
    }
    if (hotspot.drill?.transitionId) {
      setError("这个单词的转场视频已经准备好了。")
      return
    }
    if (isShowcase) {
      setError("转场视频暂未生成。")
      return
    }
    if (activeDrillHotspotId || activeTransitionHotspotId) return

    setActiveTransitionHotspotId(hotspot.id)
    setError("")

    try {
      const response = await fetch("/api/layer-demo/transition/regenerate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: sessionState.id,
          parentNodeId: node.id,
          childNodeId,
          hotspotId: hotspot.id,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        LayerDemoRegenerateResponse
      >

      if (!response.ok) {
        if (isUnauthorizedResponse(response, data)) {
          router.push("/login?next=/layer-demo")
          return
        }
        throw new Error(data.error || data.message || "转场视频任务创建失败")
      }

      if (data.session) setSessionState(data.session)
      void refreshAccount().catch(() => undefined)

      const jobId = data.jobs?.transitionJobId ?? data.job?.id
      if (!jobId) {
        throw new Error("接口未返回转场视频任务 ID")
      }
      setActiveTransitionJobId(jobId)
    } catch (transitionError) {
      setError(
        transitionError instanceof Error
          ? transitionError.message
          : "转场视频任务创建失败",
      )
      setActiveTransitionHotspotId(null)
      setActiveTransitionJobId(null)
    }
  }

  function handleToggleWordList() {
    userToggledWordListRef.current = true
    if (wordListOpen) {
      setWordListOpen(false)
      setExpandedHotspotId(null)
      return
    }
    handleFocusWordList()
  }

  function handleCloseWordList() {
    userToggledWordListRef.current = true
    setWordListOpen(false)
    setExpandedHotspotId(null)
  }

  function handleToggleRotatedStudyView() {
    setRotatedStudyView((value) => {
      const nextValue = !value
      userToggledWordListRef.current = true
      setWordListOpen(false)
      return nextValue
    })
    setExpandedHotspotId(null)
  }

  if (!node) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#f7fbfd] px-5">
        <div className="max-w-sm rounded-[1.25rem] border border-[#d8ebf4] bg-white p-5 text-center shadow-sm">
          <h1 className="text-base font-semibold text-[#0f172a]">
            学习页不存在
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#60717b]">
            当前图解页可能已经失效，可以返回重新选择。
          </p>
          <Button
            type="button"
            className="mt-4 rounded-full"
            onClick={() => router.push(returnHref)}
          >
            返回图解书
          </Button>
        </div>
      </main>
    )
  }

  const globalInteractionLocked = Boolean(
    activeDrillHotspotId || activeTransitionHotspotId,
  )

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#e7f3f8] text-[#0f172a]">
      {rotatedStudyView && viewport.isMobile ? (
        <LayerDemoMobileRotatedSurface
          viewport={viewport}
          session={sessionState}
          node={node}
          title={title}
          parentTitle={parentTitle}
          canGoBack={canGoBack}
          activeHotspotId={activeHotspotId}
          expandedHotspotId={expandedHotspotId}
          activeDrillHotspotId={activeDrillHotspotId}
          activeTransitionHotspotId={activeTransitionHotspotId}
          wordListOpen={wordListOpen}
          annotationMode={annotationMode}
          drillCostText={drillCostText}
          transitionCostText={transitionCostText}
          canGenerate={canGenerate}
          globalInteractionLocked={globalInteractionLocked}
          onBack={canGoBack ? navigateToParentNode : undefined}
          onToggleWordList={handleToggleWordList}
          onToggleRotatedStudyView={handleToggleRotatedStudyView}
          onAnnotationModeChange={setAnnotationMode}
          onHotspotClick={handleHotspotClick}
          onWordClick={handleWordClick}
          onToggleExpand={(hotspot) =>
            setExpandedHotspotId((current) =>
              current === hotspot.id ? null : hotspot.id,
            )
          }
          onDrillHotspot={(hotspot) =>
            void handleDrillHotspot(hotspot, {
              preserveRotatedView: rotatedStudyView,
              preferTransition: true,
            })
          }
          onGenerateTransition={handleGenerateTransition}
          onPlayText={playOpenFlipbookAudio}
          onCloseWordList={handleCloseWordList}
        />
      ) : (
        <>
          <section
            data-study-image-stage="true"
            className={cn(
              "absolute inset-x-0 top-0 min-h-0 overflow-hidden",
              wordListOpen
                ? "bottom-[52dvh] landscape:inset-y-0 landscape:right-[21.5rem] md:inset-y-0 md:right-[23rem]"
                : "bottom-0 landscape:inset-y-0 md:inset-y-0",
            )}
          >
            <LayerDemoStudyImage
              node={node}
              activeHotspotId={activeHotspotId}
              activeDrillHotspotId={activeDrillHotspotId}
              annotationMode={annotationMode}
              labelDensity={viewport.isMobile ? "mobile" : "desktop"}
              onHotspotClick={handleHotspotClick}
              onLabelClick={handleWordClick}
            />
          </section>

          <LayerDemoStudyChrome
            title={title}
            parentTitle={parentTitle}
            canGoBack={canGoBack}
            busy={Boolean(activeDrillHotspotId)}
            className="absolute left-3 right-3 top-3 z-40 md:left-4 md:right-auto md:top-4 md:max-w-[min(22rem,calc(100vw-30rem))]"
            onBack={canGoBack ? navigateToParentNode : undefined}
          />

          <LayerDemoStudyControls
            annotationMode={annotationMode}
            wordListOpen={wordListOpen}
            rotatedStudyView={rotatedStudyView}
            className={cn(
              "absolute left-3 right-3 top-[4.25rem] z-40 max-w-[calc(100%-1.5rem)] md:left-auto md:right-4 md:top-4 md:flex-nowrap",
              wordListOpen ? "landscape:right-[22rem] md:right-[23rem]" : "",
            )}
            onAnnotationModeChange={setAnnotationMode}
            onToggleWordList={handleToggleWordList}
            onToggleRotatedStudyView={handleToggleRotatedStudyView}
          />

          {wordListOpen ? (
            <section
              data-study-word-list="true"
              tabIndex={-1}
              className={cn(
                "absolute z-30 min-h-0 overflow-hidden",
                "inset-x-3 bottom-3 h-[min(52dvh,28rem)] pb-[env(safe-area-inset-bottom)]",
                "landscape:inset-x-auto landscape:bottom-3 landscape:right-3 landscape:top-16 landscape:h-auto landscape:w-[20rem] landscape:pb-0",
                "md:inset-x-auto md:bottom-4 md:right-4 md:top-4 md:h-auto md:w-[22rem] md:pb-0",
              )}
            >
              <LayerDemoStudyWordList
                session={sessionState}
                node={node}
                activeHotspotId={activeHotspotId}
                expandedHotspotId={expandedHotspotId}
                activeDrillHotspotId={activeDrillHotspotId}
                activeTransitionHotspotId={activeTransitionHotspotId}
                drillCostText={drillCostText}
                transitionCostText={transitionCostText}
                globalInteractionLocked={globalInteractionLocked}
                canGenerate={canGenerate}
                variant={viewport.isMobile ? "mobile" : "default"}
                onWordClick={handleWordClick}
                onToggleExpand={(hotspot) =>
                  setExpandedHotspotId((current) =>
                    current === hotspot.id ? null : hotspot.id,
                  )
                }
                onDrillHotspot={(hotspot) =>
                  void handleDrillHotspot(hotspot, {
                    preserveRotatedView: rotatedStudyView,
                    preferTransition: true,
                  })
                }
                onGenerateTransition={handleGenerateTransition}
                onPlayText={playOpenFlipbookAudio}
                onClose={handleCloseWordList}
              />
            </section>
          ) : null}
        </>
      )}

      {error ? (
        <div className="absolute left-3 right-3 top-[7.1rem] z-[70] max-h-24 overflow-y-auto rounded-2xl border border-destructive/30 bg-white/94 px-3 py-2 text-xs leading-5 text-destructive shadow-[0_18px_50px_-34px_rgba(127,29,29,0.7)] backdrop-blur md:left-4 md:right-auto md:top-[5rem] md:max-w-2xl">
          {error}
        </div>
      ) : null}

      {activeStudyTransitionData && activeStudyTransitionSourceHotspot ? (
        rotatedStudyView && viewport.isMobile && activeStudyTransition ? (
          <div className="absolute inset-0 z-[90] overflow-hidden bg-[#e7f3f8]">
            <div
              className="absolute left-1/2 top-1/2 overflow-hidden bg-[#e7f3f8]"
              style={{
                width: Math.max(1, viewport.height || 844),
                height: Math.max(1, viewport.width || 390),
                transform: "translate(-50%, -50%) rotate(90deg)",
                transformOrigin: "center center",
              }}
            >
              <LayerDemoTransitionOverlay
                transition={activeStudyTransitionData}
                trackSet={activeStudyTransitionTrackSet}
                sourceHotspot={activeStudyTransitionSourceHotspot}
                selectedHotspotId={activeStudyTransitionSourceHotspot.id}
                className="z-0 bg-[#e7f3f8]"
                fit="contain"
                onHoverHotspot={() => undefined}
                onSelectHotspot={() => undefined}
                onEnded={finishStudyTransition}
                onCancel={cancelStudyTransition}
              />
            </div>
          </div>
        ) : (
          <LayerDemoTransitionOverlay
            transition={activeStudyTransitionData}
            trackSet={activeStudyTransitionTrackSet}
            sourceHotspot={activeStudyTransitionSourceHotspot}
            selectedHotspotId={activeStudyTransitionSourceHotspot.id}
            className="z-[90] bg-[#e7f3f8]"
            fit="contain"
            onHoverHotspot={() => undefined}
            onSelectHotspot={() => undefined}
            onEnded={finishStudyTransition}
            onCancel={cancelStudyTransition}
          />
        )
      ) : null}
    </main>
  )
}
