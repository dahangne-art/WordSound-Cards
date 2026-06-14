"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  ChevronDown,
  Layers3,
  Loader2,
  MousePointerClick,
  PlayCircle,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react"

import { LayerDemoBreadcrumb } from "@/components/layer-demo/layer-demo-breadcrumb"
import { LayerDemoCanvas } from "@/components/layer-demo/layer-demo-canvas"
import { LayerDemoGenerationConfirmDialog } from "@/components/layer-demo/layer-demo-generation-confirm-dialog"
import { LayerDemoGenerationProgress } from "@/components/layer-demo/layer-demo-generation-progress"
import { LayerDemoGenerationSettingsPanel } from "@/components/layer-demo/layer-demo-generation-settings"
import {
  getLayerDemoShowcaseStudyUrl,
  getLayerDemoStudyUrl,
} from "@/components/layer-demo/layer-demo-study-utils"
import {
  LayerDemoMobileWordSheet,
  type LayerDemoMobileSheetMode,
} from "@/components/layer-demo/layer-demo-mobile-word-sheet"
import {
  getLayerDemoBreadcrumb,
  prepareLayerDemoShowcaseData,
  resetLayerDemoShowcaseSession,
} from "@/components/layer-demo/layer-demo-showcase-session"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/lib/auth-context"
import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import {
  DEFAULT_LAYER_DEMO_GENERATION_SETTINGS,
  getLayerDemoKnownInitialBudgetCredits,
  normalizeLayerDemoGenerationSettings,
} from "@/lib/layer-demo-generation-settings"
import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/lib/pricing"
import type { LayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"
import type {
  LayerDemoDrillResponse,
  LayerDemoBudgetSnapshot,
  LayerDemoFlipbookSession,
  LayerDemoGenerationSettings,
  LayerDemoHotspot,
  LayerDemoJob,
  LayerDemoNode,
  LayerDemoSessionCreateResponse,
  LayerDemoTaskStatusResponse,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

type Stage =
  | "idle"
  | "generating_root"
  | "node_ready"
  | "generating_child"
  | "generating_transition"
  | "tracking_transition"
  | "transition_ready"
  | "playing_transition"
  | "error"

const DEFAULT_PROMPT = "机场值机英语场景"
const PROMPT_MAX_LENGTH = 120
const IP_ASSETS = {
  homeHero: GARDENER_BIRD_ASSETS.hero,
}
const JOB_POLL_INTERVAL_MS = 8000
const ROOT_JOB_POLL_INTERVAL_MS = 2000
const JOB_POLL_MAX_DURATION_MS = 8 * 60 * 1000
const SESSION_PREFETCH_REFRESH_STATUSES = new Set([
  "root_ready",
  "prefetching",
  "partial_ready",
])
const LOOP_CHAIN_WARNINGS = [
  "motion_plan_queued",
  "loop_tail_queued",
  "loop_video_queued",
  "loop_track_queued",
  "loop_quality_queued",
]
const SHOWCASE_EXAMPLE_LIMIT = 7

type ApiEnvelope<T> = T & {
  success?: boolean
  message?: string
  error?: string
}

type ShowcaseExample = {
  nodeId: string
  title: string
  imageUrl: string
  hotspotCount: number
  depth: number
}

type SessionStatusPayload = Partial<LayerDemoTaskStatusResponse> & {
  session?: LayerDemoFlipbookSession
}

function stageText(stage: Stage, jobMessage?: string) {
  if (jobMessage?.includes("循环动画")) return jobMessage
  if (jobMessage && stage !== "idle" && stage !== "node_ready") return jobMessage
  if (stage === "generating_root") return "正在生成插画并识别热点"
  if (stage === "generating_child") return "正在生成细节页"
  if (stage === "generating_transition") return "正在生成转场动画"
  if (stage === "tracking_transition") return "正在追踪动画轮廓"
  if (stage === "transition_ready") return "转场准备完成"
  if (stage === "playing_transition") return ""
  if (stage === "error") return "当前步骤失败"
  return "可以先玩下面的互动示例，再输入自己的学习场景。"
}

function mobileStageText(input: {
  stage: Stage
  jobMessage?: string
  currentNode: LayerDemoNode | null
}) {
  const message = input.jobMessage ?? ""
  if (message.includes("动效") || message.includes("循环动画")) {
    return message.replace("循环动画", "页面动效")
  }
  if (message.includes("motion")) return "正在规划页面动效"
  if (message.includes("尾帧")) return "正在制作动效关键帧"
  if (message.includes("追踪")) return "正在绑定单词和物品"
  if (input.stage === "generating_root") return "正在生成插画并识别物品"
  if (input.stage === "generating_child") return "正在生成细节页"
  if (input.stage === "generating_transition") return "正在生成转场动画"
  if (input.stage === "tracking_transition") return "正在绑定转场轮廓"
  if (input.stage === "playing_transition") return ""
  if (input.stage === "error") return "当前步骤需要重试"
  if (input.currentNode) return "可以点击物品学习"
  return "输入场景，生成会动的英语图解页"
}

function breadcrumbFor(nodes: Record<string, LayerDemoNode>, nodeId: string | null) {
  if (!nodeId) return []
  const result: LayerDemoNode[] = []
  let cursor: LayerDemoNode | undefined = nodes[nodeId]
  while (cursor) {
    const current: LayerDemoNode = cursor
    result.unshift(current)
    cursor = current.parentId ? nodes[current.parentId] : undefined
  }
  return result
}

function transitionScore(transition: LayerDemoTransition) {
  return (
    (transition.videoUrl ? 20 : 0) +
    (transition.status === "ready" ? 10 : 0) -
    (transition.status === "failed" ? 10 : 0)
  )
}

function pickBestTransition(input: {
  transitions: Record<string, LayerDemoTransition>
  fromNodeId: string
  toNodeId: string
}) {
  return (
    Object.values(input.transitions)
      .filter(
        (transition) =>
          transition.fromNodeId === input.fromNodeId &&
          transition.toNodeId === input.toNodeId,
      )
      .sort((a, b) => {
        const scoreDelta = transitionScore(b) - transitionScore(a)
        if (scoreDelta !== 0) return scoreDelta
        return b.updatedAt.localeCompare(a.updatedAt)
      })[0] ?? null
  )
}

function isHotspotGenerationBusy(hotspot: LayerDemoHotspot) {
  return (
    hotspot.drill?.state === "queued" ||
    hotspot.drill?.state === "generating" ||
    hotspot.drill?.state === "generating_child" ||
    hotspot.drill?.state === "generating_transition" ||
    hotspot.drill?.state === "tracking_transition"
  )
}

function isUnauthorizedResponse(response: Response, data: ApiEnvelope<unknown>) {
  const message = data.error || data.message || ""
  return response.status === 401 || message.includes("请先登录")
}

function parentSessionForTransition(input: {
  session: LayerDemoFlipbookSession
  transition: LayerDemoTransition
}) {
  return {
    ...input.session,
    currentNodeId: input.transition.fromNodeId,
    history: breadcrumbFor(input.session.nodes, input.transition.fromNodeId).map(
      (item) => item.id,
    ),
  }
}

function mergeSessionKeepingCurrentView(
  current: LayerDemoFlipbookSession | null,
  incoming: LayerDemoFlipbookSession,
) {
  if (!current) return incoming
  const nodes = {
    ...current.nodes,
    ...incoming.nodes,
  }
  if (!nodes[current.currentNodeId]) return incoming
  const history = breadcrumbFor(nodes, current.currentNodeId).map((item) => item.id)
  return {
    ...incoming,
    nodes,
    transitions: {
      ...current.transitions,
      ...incoming.transitions,
    },
    tracks: {
      ...current.tracks,
      ...incoming.tracks,
    },
    currentNodeId: current.currentNodeId,
    history: history.length
      ? history
      : current.history.filter((nodeId) => Boolean(nodes[nodeId])),
  }
}

function buildShowcaseExamples(
  session: LayerDemoFlipbookSession,
): ShowcaseExample[] {
  const root = session.nodes[session.rootNodeId]
  if (!root?.imageUrl) return []
  const childExamples = root.childNodeIds
    .map((nodeId) => session.nodes[nodeId])
    .filter((node): node is LayerDemoNode => Boolean(node?.imageUrl))
    .map((node) => ({
      nodeId: node.id,
      title: node.title || node.userPrompt,
      imageUrl: node.imageUrl,
      hotspotCount: node.hotspots.length,
      depth: node.depth,
    }))

  return [
    {
      nodeId: root.id,
      title: root.title || root.userPrompt,
      imageUrl: root.imageUrl,
      hotspotCount: root.hotspots.length,
      depth: root.depth,
    },
    ...childExamples,
  ].slice(0, SHOWCASE_EXAMPLE_LIMIT)
}

export function LayerDemoWorkbench({
  showcaseData,
  initialSessionId,
}: {
  showcaseData: LayerDemoShowcaseData
  initialSessionId?: string
}) {
  const preparedShowcaseData = useMemo(
    () => prepareLayerDemoShowcaseData(showcaseData),
    [showcaseData],
  )
  const router = useRouter()
  const { user, ready, balance, refreshAccount } = useAuth()
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [session, setSession] = useState<LayerDemoFlipbookSession | null>(null)
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null)
  const [showcaseSession, setShowcaseSession] =
    useState<LayerDemoFlipbookSession>(() =>
      resetLayerDemoShowcaseSession(preparedShowcaseData),
    )
  const [showcaseSelectedHotspotId, setShowcaseSelectedHotspotId] =
    useState<string | null>(null)
  const [showcaseHoveredHotspotId, setShowcaseHoveredHotspotId] =
    useState<string | null>(null)
  const [showcaseActiveTransitionId, setShowcaseActiveTransitionId] =
    useState<string | null>(null)
  const [
    showcaseActiveTransitionHotspotId,
    setShowcaseActiveTransitionHotspotId,
  ] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>("idle")
  const [error, setError] = useState("")
  const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null)
  const [activeTransitionId, setActiveTransitionId] = useState<string | null>(null)
  const [activeTransitionHotspotId, setActiveTransitionHotspotId] = useState<string | null>(null)
  const [activeJobMessage, setActiveJobMessage] = useState("")
  const [mobilePromptExpanded, setMobilePromptExpanded] = useState(true)
  const [mobileSheetMode, setMobileSheetMode] =
    useState<LayerDemoMobileSheetMode>("none")
  const [mobileSheetHotspotId, setMobileSheetHotspotId] = useState<string | null>(null)
  const [isDesktopLayout, setIsDesktopLayout] = useState(false)
  const [showShowcaseGuide, setShowShowcaseGuide] = useState(true)
  const [generationSettings, setGenerationSettings] =
    useState<LayerDemoGenerationSettings>(DEFAULT_LAYER_DEMO_GENERATION_SETTINGS)
  const [budgetSnapshot, setBudgetSnapshot] =
    useState<LayerDemoBudgetSnapshot | null>(null)
  const [layerDemoJobs, setLayerDemoJobs] = useState<Record<string, LayerDemoJob>>({})
  const [generationConfirmOpen, setGenerationConfirmOpen] = useState(false)
  const [continueBudgetCredits, setContinueBudgetCredits] = useState(
    DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.budgetCapCredits + 100,
  )
  const pollTokenRef = useRef(0)

  const currentNode = useMemo(() => {
    if (!session) return null
    return session.nodes[session.currentNodeId] ?? null
  }, [session])

  const showcaseCurrentNode = useMemo(
    () => showcaseSession.nodes[showcaseSession.currentNodeId] ?? null,
    [showcaseSession.currentNodeId, showcaseSession.nodes],
  )

  const showingShowcase = !currentNode?.imageUrl
  const visibleSession = showingShowcase ? showcaseSession : session
  const visibleNode = showingShowcase ? showcaseCurrentNode : currentNode
  const canvasNode = visibleNode?.imageUrl ? visibleNode : null

  const activeTransition: LayerDemoTransition | null = useMemo(() => {
    if (!session || !activeTransitionId) return null
    return session.transitions[activeTransitionId] ?? null
  }, [activeTransitionId, session])

  const activeTrackSet: LayerDemoVideoTrackSet | null = useMemo(() => {
    if (!session || !activeTransitionId) return null
    return session.tracks[activeTransitionId] ?? null
  }, [activeTransitionId, session])

  const breadcrumbs = useMemo(
    () => breadcrumbFor(session?.nodes ?? {}, session?.currentNodeId ?? null),
    [session?.currentNodeId, session?.nodes],
  )
  const showcaseBreadcrumbs = useMemo(
    () => getLayerDemoBreadcrumb(showcaseSession.nodes, showcaseSession.currentNodeId),
    [showcaseSession.currentNodeId, showcaseSession.nodes],
  )

  const trimmedPrompt = prompt.trim()
  const rootBusy = stage === "generating_root"
  const transitionPlaying = stage === "playing_transition"
  const initialBudgetPreview: LayerDemoBudgetSnapshot = useMemo(
    () => {
      const estimatedKnownCredits =
        getLayerDemoKnownInitialBudgetCredits(generationSettings)
      const rootLoopEnabled =
        generationSettings.pageMotionMode === "root_only" ||
        generationSettings.pageMotionMode === "all_generated"
      return {
        capCredits: generationSettings.budgetCapCredits,
        estimatedKnownCredits,
        chargedCredits: 0,
        pendingChargeCredits: estimatedKnownCredits,
        failedUnchargedCredits: 0,
        remainingBudgetCredits:
          generationSettings.budgetCapCredits - estimatedKnownCredits,
        discovery: {
          knownPages: 0,
          knownHotspots: 0,
          pendingDiscoveryPages: 1,
          maxDepthReached: 0,
        },
        units: [
          {
            id: "preview:root_image",
            kind: "root_image",
            label: "首页图片",
            depth: 1,
            status: "planned",
            costCredits: LAYER_DEMO_IMAGE_COST_CREDITS,
            chargedCredits: 0,
          },
          ...(rootLoopEnabled
            ? [
                {
                  id: "preview:root_loop",
                  kind: "page_loop_video" as const,
                  label: "首页页面动效",
                  depth: 1,
                  status: "planned" as const,
                  costCredits: LAYER_DEMO_VIDEO_COST_CREDITS,
                  chargedCredits: 0,
                },
              ]
            : []),
        ],
        warnings: ["hotspots_pending"],
        updatedAt: new Date().toISOString(),
      }
    },
    [generationSettings],
  )
  const rootBalanceInsufficient =
    ready && Boolean(user) && balance < LAYER_DEMO_IMAGE_COST_CREDITS
  const canSubmit =
    Boolean(trimmedPrompt) &&
    !rootBusy &&
    !transitionPlaying &&
    ready &&
    (!user || !rootBalanceInsufficient)
  const submitButtonLabel = !ready
    ? "加载中"
    : rootBusy
      ? "生成中"
      : !user
        ? "登录后生成"
        : rootBalanceInsufficient
          ? "积分不足"
          : "生成图解书"
  const estimatedGenerationCredits =
    budgetSnapshot?.estimatedKnownCredits ?? initialBudgetPreview.estimatedKnownCredits
  const videosEnabled =
    generationSettings.pageMotionMode !== "off" ||
    generationSettings.transitionVideoMode === "prefetch"
  const submitButtonCostText =
    ready && !rootBusy
      ? rootBalanceInsufficient
        ? `至少需要 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits`
        : videosEnabled
          ? `起始已知预算 ${estimatedGenerationCredits} credits`
          : `基础 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits`
      : null
  const mobileSheetHotspot =
    canvasNode?.hotspots.find((hotspot) => hotspot.id === mobileSheetHotspotId) ??
    null
  const mobileSheetCachedChild =
    !showingShowcase &&
    Boolean(
      session &&
        currentNode &&
        mobileSheetHotspot &&
        Object.values(session.nodes).some(
          (node) =>
            node.parentId === currentNode.id &&
            node.sourceHotspotId === mobileSheetHotspot.id &&
            Boolean(node.imageUrl),
        ),
    )
  const mobileSheetDrillBusy = mobileSheetHotspot
    ? isHotspotGenerationBusy(mobileSheetHotspot)
    : false
  const drillCostText = showingShowcase
    ? "示例可免费体验"
    : mobileSheetCachedChild
      ? "已生成，点击直接进入，不再扣费"
      : mobileSheetDrillBusy
        ? "该细节页正在生成中，不会重复扣费"
        : user
          ? `进入新细节页会消耗 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits，当前余额 ${balance} credits`
          : "登录后生成自己的细节页"
  const dynamicActiveDrillHotspotId =
    !showingShowcase &&
    (stage === "generating_child" ||
      stage === "generating_transition" ||
      stage === "tracking_transition")
      ? activeTransitionHotspotId
      : null
  const activeDrillHotspotId = showingShowcase ? null : dynamicActiveDrillHotspotId
  const mobilePromptCompact = Boolean(
    currentNode?.imageUrl && !mobilePromptExpanded && !isDesktopLayout,
  )
  const mobileSheetVisible = mobileSheetMode !== "none" && Boolean(canvasNode)
  const mobileSheetHeight = mobileSheetVisible ? 260 : 0
  const currentHotspotCount = visibleNode?.hotspots.length ?? 0
  const currentNodeCount = visibleSession ? Object.keys(visibleSession.nodes).length : 0
  const visibleBudget = budgetSnapshot ?? initialBudgetPreview
  const suggestedContinueBudgetCredits = Math.max(
    generationSettings.budgetCapCredits + 100,
    (budgetSnapshot?.estimatedKnownCredits ??
      generationSettings.budgetCapCredits) + 100,
  )
  const showcaseExamples = useMemo(
    () => buildShowcaseExamples(preparedShowcaseData.session),
    [preparedShowcaseData.session],
  )
  const showGeneratingOverlay =
    rootBusy &&
    showingShowcase &&
    !session?.nodes?.[session.rootNodeId]?.imageUrl &&
    Boolean(canvasNode)
  const showShowcaseTeachingOverlay =
    showingShowcase &&
    showShowcaseGuide &&
    !showcaseSelectedHotspotId &&
    !showcaseActiveTransitionId &&
    !mobileSheetVisible &&
    !showGeneratingOverlay
  const visibleSelectedHotspotId = showingShowcase
    ? showcaseSelectedHotspotId
    : selectedHotspotId
  const visibleHoveredHotspotId = showingShowcase
    ? showcaseHoveredHotspotId
    : hoveredHotspotId
  const visibleActiveTransition: LayerDemoTransition | null = showingShowcase
    ? showcaseActiveTransitionId
      ? showcaseSession.transitions[showcaseActiveTransitionId] ?? null
      : null
    : activeTransition
  const visibleActiveTrackSet: LayerDemoVideoTrackSet | null = showingShowcase
    ? showcaseActiveTransitionId
      ? showcaseSession.tracks[showcaseActiveTransitionId] ?? null
      : null
    : activeTrackSet
  const visibleActiveTransitionHotspot = useMemo(() => {
    const hotspotId = showingShowcase
      ? showcaseActiveTransitionHotspotId
      : activeTransitionHotspotId
    if (!visibleNode || !hotspotId) return null
    return visibleNode.hotspots.find((hotspot) => hotspot.id === hotspotId) ?? null
  }, [
    activeTransitionHotspotId,
    showcaseActiveTransitionHotspotId,
    showingShowcase,
    visibleNode,
  ])
  const sectionTitle = rootBusy
    ? "正在生成你的互动图解书"
    : showingShowcase
      ? "可互动示例"
      : "你的互动图解书"
  const sectionDescription = showingShowcase
    ? "点击图中物品，听发音、看例句，并进入下一层细节页。"
    : "点击图片里的英文标签，可以听发音、看例句，也可以继续进入下一层细节页。"
  const sessionStatusHint =
    session?.openFlipbookStatus === "partial_ready"
      ? session.statusSnapshot?.lastProgressMessage || "根页已可学习，部分增强失败或暂停"
      : session?.openFlipbookStatus === "paused"
        ? session.statusSnapshot?.lastProgressMessage || "后续增强已暂停，可继续生成"
        : ""

  function nextPollToken() {
    pollTokenRef.current += 1
    return pollTokenRef.current
  }

  function isCurrentPoll(token: number) {
    return pollTokenRef.current === token
  }

  function mergeSessionUpdate(nextSession: LayerDemoFlipbookSession) {
    if (nextSession.generationSettings) {
      setGenerationSettings(
        normalizeLayerDemoGenerationSettings(nextSession.generationSettings),
      )
    }
    if (nextSession.budget) {
      const nextBudget = nextSession.budget
      setBudgetSnapshot(nextBudget)
      if (nextBudget.warnings.includes("budget_exceeded")) {
        setContinueBudgetCredits((current) =>
          Math.max(current, nextBudget.estimatedKnownCredits + 100),
        )
      }
    }
    setSession((currentSession) =>
      mergeSessionKeepingCurrentView(currentSession, nextSession),
    )
  }

  function applyTaskStatusSideEffects(
    data: ApiEnvelope<LayerDemoTaskStatusResponse>,
  ) {
    if (data.budget) {
      setBudgetSnapshot(data.budget)
      if (data.budget.warnings.includes("budget_exceeded")) {
        const estimatedKnownCredits = data.budget.estimatedKnownCredits
        setContinueBudgetCredits((current) =>
          Math.max(current, estimatedKnownCredits + 100),
        )
      }
    }
    if (data.jobs) setLayerDemoJobs(data.jobs)
  }

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 768px)")
    function handleChange() {
      setIsDesktopLayout(mediaQuery.matches)
    }
    handleChange()
    mediaQuery.addEventListener("change", handleChange)
    return () => mediaQuery.removeEventListener("change", handleChange)
  }, [])

  useEffect(() => {
    setShowcaseSession(resetLayerDemoShowcaseSession(preparedShowcaseData))
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
  }, [preparedShowcaseData])

  useEffect(() => {
    if (!initialSessionId || !ready) return
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    let cancelled = false
    const token = nextPollToken()
    setStage("generating_root")
    setError("")
    setActiveJobMessage("正在恢复账号历史")
    fetch(`/api/layer-demo/sessions/${encodeURIComponent(initialSessionId)}`)
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
          SessionStatusPayload & {
            record?: unknown
          }
        >
        if (!response.ok) {
          throw new Error(data.error || data.message || "历史记录读取失败")
        }
        if (!data.session) {
          throw new Error("接口未返回互动图解书 session")
        }
        if (cancelled || !isCurrentPoll(token)) return
        clearShowcaseInteraction()
        if (data.budget) setBudgetSnapshot(data.budget)
        if (data.jobs) setLayerDemoJobs(data.jobs)
        mergeSessionUpdate(data.session)
        setPrompt(data.session.nodes[data.session.rootNodeId]?.userPrompt ?? DEFAULT_PROMPT)
        setSelectedHotspotId(null)
        setHoveredHotspotId(null)
        setMobileSheetMode("none")
        setMobileSheetHotspotId(null)
        setActiveTransitionId(null)
        setActiveTransitionHotspotId(null)
        setActiveJobMessage("")
        setStage(data.session.nodes[data.session.currentNodeId]?.imageUrl ? "node_ready" : "idle")
      })
      .catch((err) => {
        if (cancelled || !isCurrentPoll(token)) return
        const message = err instanceof Error ? err.message : "历史记录读取失败"
        setError(
          message.includes("请先登录")
            ? "请先登录后打开账号里的互动图解书历史"
            : message,
        )
        setActiveJobMessage("")
        setStage("error")
      })

    return () => {
      cancelled = true
    }
  }, [initialSessionId, ready, router, user])

  function applySessionNode(input: {
    nextSession: LayerDemoFlipbookSession
    node: LayerDemoNode
  }) {
    setSession({
      ...input.nextSession,
      currentNodeId: input.node.id,
      history: input.nextSession.history.includes(input.node.id)
        ? input.nextSession.history
        : [...input.nextSession.history, input.node.id],
    })
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
  }

  function playTransitionToChild(input: {
    nextSession: LayerDemoFlipbookSession
    transition: LayerDemoTransition
    hotspotId: string
  }) {
    setSession(
      parentSessionForTransition({
        session: input.nextSession,
        transition: input.transition,
      }),
    )
    setActiveTransitionId(input.transition.id)
    setActiveTransitionHotspotId(input.hotspotId)
    setSelectedHotspotId(input.hotspotId)
    setHoveredHotspotId(null)
    setActiveJobMessage("")
    setStage("playing_transition")
  }

  async function pollJob(input: {
    sessionId: string
    jobId: string
    token: number
    intervalMs?: number
    immediate?: boolean
    onReady: (data: ApiEnvelope<LayerDemoTaskStatusResponse>) => void
    onFailed?: (data: ApiEnvelope<LayerDemoTaskStatusResponse>) => void
  }) {
    const startedAt = Date.now()
    let firstAttempt = true
    while (isCurrentPoll(input.token)) {
      if (Date.now() - startedAt > JOB_POLL_MAX_DURATION_MS) {
        if (isCurrentPoll(input.token)) {
          setError("任务仍在后台生成，请稍后刷新查看")
          setStage("error")
          setActiveJobMessage("")
        }
        return
      }

      if (!firstAttempt || !input.immediate) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, input.intervalMs ?? JOB_POLL_INTERVAL_MS),
        )
      }
      firstAttempt = false
      if (!isCurrentPoll(input.token)) return

      try {
        const response = await fetch(
          `/api/layer-demo/task/status?sessionId=${encodeURIComponent(
            input.sessionId,
          )}&jobId=${encodeURIComponent(input.jobId)}`,
        )
        const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
          LayerDemoTaskStatusResponse
        >
        if (!isCurrentPoll(input.token)) return
        if (!response.ok) {
          if (isUnauthorizedResponse(response, data)) {
            router.push("/login?next=/layer-demo")
            return
          }
          throw new Error(data.error || data.message || "任务状态读取失败")
        }
        applyTaskStatusSideEffects(data)
        if (data.session) {
          mergeSessionUpdate(data.session)
        }
        setActiveJobMessage(
          data.ui?.secondaryProgress?.label ??
            data.ui?.primaryProgress?.label ??
            data.job?.progress?.message ??
            "",
        )
        if (!data.ready) {
          continue
        }
        if (data.job?.status === "failed") {
          input.onFailed?.(data)
          void refreshAccount().catch(() => undefined)
          if (!input.onFailed) {
            setError(data.job.error?.message || "任务失败，请稍后重试")
            setStage("error")
          }
          setActiveJobMessage("")
          return
        }
        if (
          data.nextJob &&
          [
            "motion_plan",
            "loop_tail_image",
            "loop_video",
            "loop_track",
            "loop_quality",
          ].includes(data.nextJob.type)
        ) {
          void pollJob({
            sessionId: input.sessionId,
            jobId: data.nextJob.id,
            token: input.token,
            onReady: (loopStatus) => {
              if (loopStatus.session) mergeSessionUpdate(loopStatus.session)
            },
            onFailed: (loopStatus) => {
              if (loopStatus.session) mergeSessionUpdate(loopStatus.session)
            },
          })
        }
        input.onReady(data)
        setActiveJobMessage("")
        return
      } catch (err) {
        if (!isCurrentPoll(input.token)) return
        setError(err instanceof Error ? err.message : "任务状态读取失败")
        setStage("error")
        setActiveJobMessage("")
        return
      }
    }
  }

  async function pollTransitionEnhancement(input: {
    sessionId: string
    job: LayerDemoJob
    hotspotId: string
    token: number
  }) {
    await pollJob({
      sessionId: input.sessionId,
      jobId: input.job.id,
      token: input.token,
      onReady: (data) => {
        if (!isCurrentPoll(input.token)) return
        if (data.session) mergeSessionUpdate(data.session)
        if (data.job?.type === "transition_video" && data.transition) {
          if (data.nextJob) {
            void pollTransitionEnhancement({
              sessionId: input.sessionId,
              job: data.nextJob,
              hotspotId: input.hotspotId,
              token: input.token,
            })
          }
        }
      },
      onFailed: (data) => {
        if (!isCurrentPoll(input.token)) return
        if (data.session) mergeSessionUpdate(data.session)
      },
    })
  }

  async function pollTransitionForNavigation(input: {
    sessionId: string
    job: LayerDemoJob
    hotspotId: string
    token: number
  }) {
    if (input.job.type === "loop_video") {
      void pollJob({
        sessionId: input.sessionId,
        jobId: input.job.id,
        token: input.token,
        onReady: (data) => {
          if (data.session) mergeSessionUpdate(data.session)
        },
        onFailed: (data) => {
          if (data.session) mergeSessionUpdate(data.session)
        },
      })
      setError("细节页已生成，但转场任务未创建")
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      setStage("error")
      return
    }
    setStage("generating_transition")
    setActiveJobMessage(input.job.progress?.message ?? "转场动画排队中")
    await pollJob({
      sessionId: input.sessionId,
      jobId: input.job.id,
      token: input.token,
      onReady: (data) => {
        if (!isCurrentPoll(input.token)) return
        if (!data.session || !data.transition) {
          setError("转场任务完成但未返回动画")
          setActiveTransitionId(null)
          setActiveTransitionHotspotId(null)
          setStage("error")
          return
        }
        playTransitionToChild({
          nextSession: data.session,
          transition: data.transition,
          hotspotId: input.hotspotId,
        })
        if (data.nextJob) {
          void pollTransitionEnhancement({
            sessionId: data.session.id,
            job: data.nextJob,
            hotspotId: input.hotspotId,
            token: input.token,
          })
        }
      },
      onFailed: (data) => {
        if (!isCurrentPoll(input.token)) return
        if (data.session && data.transition) {
          playTransitionToChild({
            nextSession: data.session,
            transition: data.transition,
            hotspotId: input.hotspotId,
          })
          return
        }
        if (data.session) mergeSessionUpdate(data.session)
        setError(data.job?.error?.message || "转场生成失败")
        setActiveTransitionId(null)
        setActiveTransitionHotspotId(null)
        setStage("error")
      },
    })
  }

  async function requestTransitionForReadyChild(input: {
    sessionId: string
    parentNodeId: string
    hotspotId: string
    token: number
  }) {
    if (!ready) return
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    if (balance < LAYER_DEMO_VIDEO_COST_CREDITS) {
      setError(`余额不足，生成转场视频需要 ${LAYER_DEMO_VIDEO_COST_CREDITS} credits`)
      setStage("error")
      return
    }
    if (!isCurrentPoll(input.token)) return
    setStage("generating_transition")
    setActiveJobMessage("转场动画排队中")
    try {
      const response = await fetch("/api/layer-demo/drill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: input.sessionId,
          parentNodeId: input.parentNodeId,
          hotspotId: input.hotspotId,
          options: {
            generateTransition: generationSettings.transitionVideoMode !== "off",
            trackTransition: generationSettings.transitionVideoMode === "on_click",
          },
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        LayerDemoDrillResponse
      >
      if (!isCurrentPoll(input.token)) return
      if (!response.ok) {
        if (isUnauthorizedResponse(response, data)) {
          router.push("/login?next=/layer-demo")
          return
        }
        throw new Error(data.error || data.message || "转场任务创建失败")
      }
      void refreshAccount().catch(() => undefined)
      if (!data.session) {
        throw new Error("接口未返回 session")
      }
      mergeSessionUpdate(data.session)
      if (data.transition) {
        playTransitionToChild({
          nextSession: data.session,
          transition: data.transition,
          hotspotId: input.hotspotId,
        })
        return
      }
      if (data.job?.type === "transition_video") {
        void pollTransitionForNavigation({
          sessionId: data.session.id,
          job: data.job,
          hotspotId: input.hotspotId,
          token: input.token,
        })
        return
      }
      if (data.childNode) {
        applySessionNode({
          nextSession: data.session,
          node: data.childNode,
        })
        setActiveTransitionId(null)
        setActiveTransitionHotspotId(null)
        setStage("node_ready")
        return
      }
      setError("细节页已生成，但转场任务未创建")
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      setStage("error")
    } catch (err) {
      if (!isCurrentPoll(input.token)) return
      setError(err instanceof Error ? err.message : "转场任务创建失败")
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      setStage("error")
    }
  }

  useEffect(() => {
    if (!session?.id || !activeTransitionId || stage !== "playing_transition") {
      return undefined
    }
    let cancelled = false
    const timer = window.setInterval(() => {
      fetch(
        `/api/layer-demo/task/status?sessionId=${encodeURIComponent(
          session.id,
        )}&transitionId=${encodeURIComponent(activeTransitionId)}`,
      )
        .then(async (response) => {
          const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
            SessionStatusPayload
          >
          if (!response.ok && isUnauthorizedResponse(response, data)) {
            router.push("/login?next=/layer-demo")
            return {}
          }
          return data
        })
        .then((data: ApiEnvelope<SessionStatusPayload>) => {
          if (cancelled || !data.session) return
          if ("budget" in data && data.budget) {
            setBudgetSnapshot(data.budget as LayerDemoBudgetSnapshot)
          }
          if ("jobs" in data && data.jobs) {
            setLayerDemoJobs(data.jobs as Record<string, LayerDemoJob>)
          }
          mergeSessionUpdate(data.session)
        })
        .catch(() => undefined)
    }, JOB_POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [activeTransitionId, router, session?.id, stage])

  useEffect(() => {
    if (!session?.id || activeTransitionId || rootBusy) return undefined
    if (
      !SESSION_PREFETCH_REFRESH_STATUSES.has(session.openFlipbookStatus ?? "") &&
      !Object.values(session.nodes).some((node) =>
        LOOP_CHAIN_WARNINGS.some((warning) =>
          node.diagnostics.warnings.includes(warning),
        ),
      )
    ) {
      return undefined
    }
    let cancelled = false
    const timer = window.setInterval(() => {
      fetch(
        `/api/layer-demo/task/status?sessionId=${encodeURIComponent(
          session.id,
        )}`,
      )
        .then(async (response) => {
          const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
            SessionStatusPayload
          >
          if (!response.ok && isUnauthorizedResponse(response, data)) {
            router.push("/login?next=/layer-demo")
            return {}
          }
          return data
        })
        .then((data: ApiEnvelope<SessionStatusPayload>) => {
          if (cancelled || !data.session) return
          if ("budget" in data && data.budget) {
            setBudgetSnapshot(data.budget as LayerDemoBudgetSnapshot)
          }
          if ("jobs" in data && data.jobs) {
            setLayerDemoJobs(data.jobs as Record<string, LayerDemoJob>)
          }
          mergeSessionUpdate(data.session)
        })
        .catch(() => undefined)
    }, JOB_POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [activeTransitionId, rootBusy, router, session?.id, session?.nodes, session?.openFlipbookStatus])

  async function generate() {
    if (!trimmedPrompt) {
      setError("请输入场景或主题")
      setStage("error")
      return
    }
    if (trimmedPrompt.length > PROMPT_MAX_LENGTH) {
      setError(`主题最多 ${PROMPT_MAX_LENGTH} 个字符`)
      setStage("error")
      return
    }
    if (!ready) return
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    if (balance < LAYER_DEMO_IMAGE_COST_CREDITS) {
      setError(`余额不足，本次至少需要 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits`)
      setStage("error")
      return
    }

    setStage("generating_root")
    setError("")
    setActiveJobMessage("")
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setMobilePromptExpanded(false)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setBudgetSnapshot(initialBudgetPreview)
    setLayerDemoJobs({})
    const token = nextPollToken()

    try {
      const response = await fetch("/api/layer-demo/session/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: trimmedPrompt,
          generationSettings,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        LayerDemoSessionCreateResponse
      >
      if (!response.ok) {
        if (isUnauthorizedResponse(response, data)) {
          router.push("/login?next=/layer-demo")
          return
        }
        throw new Error(data.error || data.message || "生成失败，请稍后重试")
      }
      void refreshAccount().catch(() => undefined)
      if (!data.sessionId || !data.rootNodeId) {
        throw new Error("接口未返回任务凭证")
      }
      if (data.settings) {
        setGenerationSettings(normalizeLayerDemoGenerationSettings(data.settings))
      }
      if (data.budget) {
        setBudgetSnapshot(data.budget)
      }
      if (data.job) {
        setLayerDemoJobs({ [data.job.id]: data.job })
      }
      if (data.ready && data.session && data.rootNode?.imageUrl) {
        clearShowcaseInteraction()
        setSession(data.session)
        setSelectedHotspotId(null)
        setStage("node_ready")
        return
      }
      const rootJobId = data.rootJobId ?? data.job?.id
      if (!rootJobId) {
        throw new Error("接口未返回任务 ID")
      }
      setActiveJobMessage(data.job?.progress?.message ?? data.message ?? "任务已创建，等待生成插画")
      void pollJob({
        sessionId: data.sessionId,
        jobId: rootJobId,
        token,
        immediate: true,
        intervalMs: ROOT_JOB_POLL_INTERVAL_MS,
        onReady: (status) => {
          void refreshAccount().catch(() => undefined)
          if (!status.session || !status.node?.imageUrl) {
            setError("任务完成但未返回根页面")
            setStage("error")
            return
          }
          clearShowcaseInteraction()
          setSession(status.session)
          setSelectedHotspotId(null)
          setStage("node_ready")
          setActiveJobMessage(
            status.ui?.secondaryProgress?.label ??
              status.ui?.primaryProgress?.label ??
              "",
          )
        },
        onFailed: (status) => {
          void refreshAccount().catch(() => undefined)
          setError(status.job?.error?.message || "生成失败，请稍后重试")
          setStage("error")
        },
      })
    } catch (err) {
      if (!isCurrentPoll(token)) return
      void refreshAccount().catch(() => undefined)
      setError(err instanceof Error ? err.message : "生成失败，请稍后重试")
      setStage("error")
    }
  }

  function reset() {
    nextPollToken()
    setPrompt(DEFAULT_PROMPT)
    setSession(null)
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setShowcaseSession(resetLayerDemoShowcaseSession(preparedShowcaseData))
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setMobilePromptExpanded(true)
    setShowShowcaseGuide(true)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setActiveJobMessage("")
    setBudgetSnapshot(null)
    setLayerDemoJobs({})
    setContinueBudgetCredits(DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.budgetCapCredits + 100)
    setError("")
    setStage("idle")
  }

  function requestGeneration() {
    if (!ready || rootBusy || transitionPlaying) return
    if (!trimmedPrompt) {
      setError("请输入场景或主题")
      setStage("error")
      return
    }
    if (trimmedPrompt.length > PROMPT_MAX_LENGTH) {
      setError(`主题最多 ${PROMPT_MAX_LENGTH} 个字符`)
      setStage("error")
      return
    }
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    setError("")
    setBudgetSnapshot(initialBudgetPreview)
    setGenerationConfirmOpen(true)
  }

  async function handleContinueBudget() {
    if (!session?.id || !ready) return
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    const nextBudgetCapCredits = Math.max(
      continueBudgetCredits,
      suggestedContinueBudgetCredits,
    )
    const nextSettings = normalizeLayerDemoGenerationSettings({
      ...generationSettings,
      budgetCapCredits: nextBudgetCapCredits,
    })
    setGenerationSettings(nextSettings)
    setActiveJobMessage("正在提高预算并继续预生成")
    setError("")

    try {
      const response = await fetch("/api/layer-demo/session/continue", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: session.id,
          budgetCapCredits: nextSettings.budgetCapCredits,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        {
          session?: LayerDemoFlipbookSession
          budget?: LayerDemoBudgetSnapshot
          createdJobs?: LayerDemoJob[]
        }
      >
      if (!response.ok) {
        if (isUnauthorizedResponse(response, data)) {
          router.push("/login?next=/layer-demo")
          return
        }
        throw new Error(data.error || data.message || "继续生成失败")
      }
      if (data.budget) setBudgetSnapshot(data.budget)
      if (data.createdJobs?.length) {
        const createdJobs = data.createdJobs
        setLayerDemoJobs((current) => ({
          ...current,
          ...Object.fromEntries(createdJobs.map((job) => [job.id, job])),
        }))
      }
      if (data.session) {
        mergeSessionUpdate(data.session)
        setStage("node_ready")
      }
      void refreshAccount().catch(() => undefined)
      setContinueBudgetCredits(nextSettings.budgetCapCredits + 100)
      setActiveJobMessage(
        data.createdJobs?.length
          ? `已继续创建 ${data.createdJobs.length} 个预生成任务`
          : "预算已更新，当前没有新的可生成任务",
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "继续生成失败")
      setStage("error")
    }
  }

  function clearShowcaseInteraction() {
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
  }

  function handleSelectHotspot(hotspot: LayerDemoHotspot) {
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
  }

  function handleShowcaseSelectHotspot(hotspot: LayerDemoHotspot) {
    setShowShowcaseGuide(false)
    setShowcaseSelectedHotspotId(hotspot.id)
    setShowcaseHoveredHotspotId(null)
  }

  function handleVisibleSelectHotspot(hotspot: LayerDemoHotspot) {
    if (showingShowcase) {
      handleShowcaseSelectHotspot(hotspot)
      return
    }
    handleSelectHotspot(hotspot)
  }

  function handleVisibleHoverHotspot(hotspotId: string | null) {
    if (showingShowcase) {
      setShowcaseHoveredHotspotId(hotspotId)
      return
    }
    setHoveredHotspotId(hotspotId)
  }

  function handleMobileOpenHotspot(hotspot: LayerDemoHotspot) {
    handleVisibleSelectHotspot(hotspot)
    setMobileSheetHotspotId(hotspot.id)
    setMobileSheetMode("word_detail")
  }

  function handleMobileOpenWordList() {
    if (!canvasNode?.hotspots.length) return
    setMobileSheetHotspotId(
      visibleSelectedHotspotId ?? canvasNode.hotspots[0]?.id ?? null,
    )
    setMobileSheetMode("word_list")
  }

  function switchShowcaseNode(nodeId: string) {
    const node = showcaseSession.nodes[nodeId]
    if (!node) return
    setShowcaseSession({
      ...showcaseSession,
      currentNodeId: node.id,
      history: showcaseSession.history.includes(node.id)
        ? showcaseSession.history
        : [...showcaseSession.history, node.id],
      activeTransitionId: undefined,
    })
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
  }

  function selectShowcaseExample(nodeId: string) {
    const node = preparedShowcaseData.session.nodes[nodeId]
    if (!node) return
    setShowcaseSession({
      ...preparedShowcaseData.session,
      currentNodeId: node.id,
      history: getLayerDemoBreadcrumb(preparedShowcaseData.session.nodes, node.id).map(
        (item) => item.id,
      ),
      activeTransitionId: undefined,
      activeHotspotId: undefined,
    })
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setShowShowcaseGuide(false)
  }

  function handleShowcaseDrillHotspot(hotspot: LayerDemoHotspot) {
    const childNodeId = hotspot.drill?.childNodeId
    const transitionId =
      hotspot.drill?.transitionId ?? preparedShowcaseData.showcaseTransitionId
    const transition = showcaseSession.transitions[transitionId]

    setShowcaseSelectedHotspotId(hotspot.id)
    setShowcaseHoveredHotspotId(null)
    setShowShowcaseGuide(false)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)

    if (!childNodeId || !showcaseSession.nodes[childNodeId]) return

    if (transition?.status === "ready" && transition.videoUrl) {
      setShowcaseActiveTransitionHotspotId(hotspot.id)
      setShowcaseActiveTransitionId(transitionId)
      return
    }

    switchShowcaseNode(childNodeId)
  }

  function handleVisibleDrillHotspot(hotspot: LayerDemoHotspot) {
    if (showingShowcase) {
      handleShowcaseDrillHotspot(hotspot)
      return
    }
    void handleDrillHotspot(hotspot)
  }

  async function handleDrillHotspot(hotspot: LayerDemoHotspot) {
    if (!session || !currentNode || rootBusy || transitionPlaying) return
    if (isHotspotGenerationBusy(hotspot)) return
    if (!ready) return
    if (!user) {
      router.push("/login?next=/layer-demo")
      return
    }
    if (balance < LAYER_DEMO_IMAGE_COST_CREDITS) {
      setError(`余额不足，生成细节页需要 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits`)
      setStage("error")
      return
    }
    setError("")
    setActiveJobMessage("")
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setStage("generating_child")
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
    setActiveTransitionHotspotId(hotspot.id)
    const token = nextPollToken()

    try {
      const cachedChild = Object.values(session.nodes).find(
        (node) => node.parentId === currentNode.id && node.sourceHotspotId === hotspot.id,
      )
      if (cachedChild) {
        const cachedTransition = pickBestTransition({
          transitions: session.transitions,
          fromNodeId: currentNode.id,
          toNodeId: cachedChild.id,
        })
        setSession({
          ...session,
          currentNodeId: currentNode.id,
        })
        if (cachedTransition) {
          playTransitionToChild({
            nextSession: session,
            transition: cachedTransition,
            hotspotId: hotspot.id,
          })
          return
        }
        if (generationSettings.transitionVideoMode === "on_click") {
          void requestTransitionForReadyChild({
            sessionId: session.id,
            parentNodeId: currentNode.id,
            hotspotId: hotspot.id,
            token,
          })
          return
        }
        applySessionNode({
          nextSession: session,
          node: cachedChild,
        })
        setActiveTransitionId(null)
        setActiveTransitionHotspotId(null)
        setStage("node_ready")
        return
      }

      const response = await fetch("/api/layer-demo/drill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: session.id,
          parentNodeId: currentNode.id,
          hotspotId: hotspot.id,
          options: {
            generateTransition: generationSettings.transitionVideoMode !== "off",
            trackTransition: generationSettings.transitionVideoMode === "on_click",
            generateLoopVideo: generationSettings.pageMotionMode === "all_generated",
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
        throw new Error(data.error || data.message || "进入细节失败")
      }
      void refreshAccount().catch(() => undefined)
      if (!data.session) {
        throw new Error("接口未返回 session")
      }
      mergeSessionUpdate(data.session)
      if (data.ready && data.childNode && data.transition) {
        playTransitionToChild({
          nextSession: data.session,
          transition: data.transition,
          hotspotId: hotspot.id,
        })
        return
      }
      if (data.ready && data.childNode) {
        if (data.jobs?.transitionJobId && data.job) {
          void pollTransitionForNavigation({
            sessionId: data.session.id,
            job: data.job,
            hotspotId: hotspot.id,
            token,
          })
          return
        }
        applySessionNode({
          nextSession: data.session,
          node: data.childNode,
        })
        setActiveTransitionId(null)
        setActiveTransitionHotspotId(null)
        setStage("node_ready")
        setError("")
        return
      }
      const childJobId = data.childJobId ?? data.jobs?.childJobId ?? data.job?.id
      if (!childJobId) {
        throw new Error("接口未返回细节页任务 ID")
      }
      setActiveJobMessage(data.job?.progress?.message ?? "细节页排队中")
      void pollJob({
        sessionId: data.session.id,
        jobId: childJobId,
        token,
        onReady: (status) => {
          void refreshAccount().catch(() => undefined)
          if (!status.session || !status.node?.imageUrl) {
            setError("细节页任务完成但未返回页面")
            setStage("error")
            return
          }
          if (status.transition) {
            playTransitionToChild({
              nextSession: status.session,
              transition: status.transition,
              hotspotId: hotspot.id,
            })
            if (status.nextJob) {
              void pollTransitionEnhancement({
                sessionId: status.session.id,
                job: status.nextJob,
                hotspotId: hotspot.id,
                token,
              })
            }
            return
          }
          if (status.nextJob) {
            void pollTransitionForNavigation({
              sessionId: status.session.id,
              job: status.nextJob,
              hotspotId: hotspot.id,
              token,
            })
            return
          }
          applySessionNode({
            nextSession: status.session,
            node: status.node,
          })
          setActiveTransitionId(null)
          setActiveTransitionHotspotId(null)
          setStage("node_ready")
        },
        onFailed: (status) => {
          void refreshAccount().catch(() => undefined)
          if (status.session) mergeSessionUpdate(status.session)
          setError(status.job?.error?.message || "进入细节失败")
          setActiveTransitionId(null)
          setActiveTransitionHotspotId(null)
          setStage("error")
        },
      })
    } catch (err) {
      if (!isCurrentPoll(token)) return
      void refreshAccount().catch(() => undefined)
      setError(err instanceof Error ? err.message : "进入细节失败")
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      setStage("error")
    }
  }

  function finishTransition() {
    if (!session || !activeTransition) {
      setStage("node_ready")
      return
    }
    const childNode = session.nodes[activeTransition.toNodeId]
    if (!childNode) {
      setActiveTransitionId(null)
      setActiveTransitionHotspotId(null)
      setStage("node_ready")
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
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setHoveredHotspotId(null)
    setStage("node_ready")
  }

  function finishShowcaseTransition() {
    const transition = showcaseActiveTransitionId
      ? showcaseSession.transitions[showcaseActiveTransitionId]
      : null
    if (!transition) {
      setShowcaseActiveTransitionId(null)
      setShowcaseActiveTransitionHotspotId(null)
      return
    }
    const childNode = showcaseSession.nodes[transition.toNodeId]
    if (!childNode) {
      setShowcaseActiveTransitionId(null)
      setShowcaseActiveTransitionHotspotId(null)
      return
    }
    setShowcaseSession({
      ...showcaseSession,
      currentNodeId: childNode.id,
      history: showcaseSession.history.includes(childNode.id)
        ? showcaseSession.history
        : [...showcaseSession.history, childNode.id],
      activeTransitionId: undefined,
    })
    setShowcaseSelectedHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
  }

  function cancelTransition() {
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setHoveredHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setStage("node_ready")
  }

  function cancelShowcaseTransition() {
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
    setShowcaseHoveredHotspotId(null)
  }

  function finishVisibleTransition() {
    if (showingShowcase) {
      finishShowcaseTransition()
      return
    }
    finishTransition()
  }

  function cancelVisibleTransition() {
    if (showingShowcase) {
      cancelShowcaseTransition()
      return
    }
    cancelTransition()
  }

  function navigateShowcaseNode(nodeId: string) {
    if (!showcaseSession.nodes[nodeId]) return
    setShowShowcaseGuide(false)
    setShowcaseActiveTransitionId(null)
    setShowcaseActiveTransitionHotspotId(null)
    setShowcaseHoveredHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setShowcaseSession({
      ...showcaseSession,
      currentNodeId: nodeId,
      history: getLayerDemoBreadcrumb(showcaseSession.nodes, nodeId).map(
        (item) => item.id,
      ),
      activeTransitionId: undefined,
    })
    setShowcaseSelectedHotspotId(null)
  }

  function navigateNode(nodeId: string) {
    if (!session || !session.nodes[nodeId]) return
    nextPollToken()
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setHoveredHotspotId(null)
    setMobileSheetMode("none")
    setMobileSheetHotspotId(null)
    setActiveJobMessage("")
    setSession({
      ...session,
      currentNodeId: nodeId,
      history: breadcrumbFor(session.nodes, nodeId).map((item) => item.id),
    })
    setSelectedHotspotId(null)
    setStage("node_ready")
  }

  function openStudyPage() {
    if (!visibleSession || !canvasNode) return
    if (showingShowcase) {
      router.push(
        getLayerDemoShowcaseStudyUrl({
          nodeId: canvasNode.id,
        }),
      )
      return
    }
    if (!session || !currentNode) return
    router.push(
      getLayerDemoStudyUrl({
        sessionId: session.id,
        nodeId: currentNode.id,
      }),
    )
  }

  return (
    <section className="relative z-20 mx-auto max-w-6xl overflow-x-hidden px-4 pb-24 pt-6 sm:px-6 md:pb-20 md:pt-9">
      <LayerDemoGenerationConfirmDialog
        open={generationConfirmOpen}
        settings={generationSettings}
        budget={visibleBudget}
        balance={balance}
        confirmDisabled={
          !ready || rootBusy || transitionPlaying || rootBalanceInsufficient
        }
        onOpenChange={setGenerationConfirmOpen}
        onConfirm={() => {
          setGenerationConfirmOpen(false)
          void generate()
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-[-10%] top-[-6rem] -z-10 h-[26rem] overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute inset-x-0 top-0 h-[18rem] bg-[radial-gradient(ellipse_at_top,#e8f7ff_0%,rgba(232,247,255,0.62)_36%,rgba(250,248,244,0)_74%)]" />
        <div className="absolute left-1/2 top-8 h-52 w-[36rem] -translate-x-1/2 rounded-[50%] border border-[#b7e3f6]/45" />
        <div className="absolute left-1/2 top-16 h-60 w-[50rem] -translate-x-1/2 rounded-[50%] border border-[#dbeef6]/55" />
      </div>

      <div className="flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
          <span className="relative h-7 w-7 overflow-hidden rounded-full border border-[#bfe5f8] bg-white">
            <Image
              src={IP_ASSETS.homeHero}
              alt=""
              fill
              sizes="28px"
              className="scale-125 object-cover"
            />
          </span>
          从主题到可点击图解书
        </div>

        <h1 className="mt-4 max-w-[23rem] font-serif text-[2.35rem] font-semibold leading-[1.08] text-balance sm:max-w-4xl sm:text-5xl lg:text-[3.6rem]">
          把课堂场景变成
          <span className="relative mx-2 inline-block px-1 text-[#0ea5e9]">
            <span className="relative z-10 italic">AI</span>
            <span className="absolute inset-x-0 bottom-1 h-2 rotate-[-2deg] rounded-full bg-[#8bd8ff]/45" />
          </span>
          <span className="inline-block whitespace-nowrap">互动英语图解书</span>
        </h1>
        <p className="mt-3 max-w-xs text-sm leading-6 text-pretty text-[#6d7680] sm:max-w-2xl">
          输入一个学习场景，自动生成插画、识别可点击物品、贴上英语单词，并支持继续进入下一层细节页。
        </p>
      </div>

      <div className="mt-6 w-full sm:mt-7">
        <div className="relative overflow-hidden rounded-[1.5rem] border border-[#c9e7f4] bg-white/90 p-3 text-left shadow-[0_24px_80px_-52px_rgba(14,116,144,0.82)] backdrop-blur focus-within:ring-2 focus-within:ring-[#7dd3fc] md:rounded-[1.8rem] md:p-4">
          <div
            className="pointer-events-none absolute inset-x-10 bottom-0 h-20 bg-[#dff5ff]/70 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative">
            <div className="mb-3 flex items-center gap-3 md:hidden">
              <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-[#bfe5f8] bg-white">
                <Image
                  src={IP_ASSETS.homeHero}
                  alt=""
                  fill
                  sizes="56px"
                  className="scale-110 object-cover"
                />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#0f172a]">
                  图解书小助手
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-[#6d7680]">
                  主题进来，图解页出去
                </span>
              </span>
              {mobilePromptCompact ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="ml-auto h-10 shrink-0 rounded-full px-3 text-xs"
                  onClick={() => setMobilePromptExpanded(true)}
                >
                  <ChevronDown className="h-4 w-4" />
                  换场景
                </Button>
              ) : null}
            </div>

            {mobilePromptCompact ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#d8ebf4] bg-white/72 px-3 py-3 md:hidden">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1681ad]">
                    当前学习场景
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-[#0f172a]">
                    {trimmedPrompt || visibleNode?.userPrompt}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-10 shrink-0 rounded-full px-3 text-xs"
                  onClick={() => setMobilePromptExpanded(true)}
                >
                  <ChevronDown className="h-4 w-4" />
                  展开
                </Button>
              </div>
            ) : (
              <>
                <div>
                  <Textarea
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault()
                        requestGeneration()
                      }
                    }}
                    maxLength={PROMPT_MAX_LENGTH}
                    className="min-h-28 resize-none border-0 bg-transparent px-3 py-3 text-base leading-7 shadow-none placeholder:text-[#9aa8b3] focus-visible:ring-0 focus-visible:ring-offset-0 md:min-h-32"
                    placeholder="输入一个英语学习场景，例如：机场候机厅的常见设施"
                    disabled={rootBusy}
                  />
                </div>

                <div className="mt-3 space-y-3 border-t border-[#d8ebf4] px-1 pt-3">
                  <LayerDemoGenerationSettingsPanel
                    value={generationSettings}
                    disabled={Boolean(session) || rootBusy || transitionPlaying}
                    balance={balance}
                    signedIn={Boolean(user)}
                    onChange={(nextSettings) =>
                      setGenerationSettings(
                        normalizeLayerDemoGenerationSettings(nextSettings),
                      )
                    }
                  />

                  <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:flex md:justify-end">
                      <Button
                        type="button"
                        onClick={requestGeneration}
                        disabled={!canSubmit}
                        className="h-14 rounded-full bg-[#a7dcff] px-5 text-sm font-semibold text-[#0f172a] shadow-[0_18px_42px_-28px_rgba(14,165,233,0.9)] hover:bg-[#86cdf7] md:min-w-40"
                      >
                        {rootBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : null}
                        <span className="flex flex-col items-center leading-tight">
                          <span>{submitButtonLabel}</span>
                          {submitButtonCostText ? (
                            <span className="mt-1 text-[11px] font-medium text-[#155a78]">
                              {submitButtonCostText}
                            </span>
                          ) : null}
                        </span>
                        {!rootBusy ? <ArrowRight className="h-4 w-4" /> : null}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={reset}
                        disabled={rootBusy && !currentNode?.imageUrl}
                        className="h-14 rounded-full px-4 md:px-4"
                        aria-label="清空并回到示例"
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span className="hidden md:inline">清空</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <LayerDemoGenerationProgress
          budget={budgetSnapshot}
          jobs={layerDemoJobs}
          message={activeJobMessage}
          continueBudgetCredits={continueBudgetCredits}
          onContinueBudget={handleContinueBudget}
          onContinueBudgetChange={(value) => {
            if (Number.isFinite(value)) {
              setContinueBudgetCredits(Math.max(0, Math.trunc(value)))
            }
          }}
        />
      </div>

      {visibleSession && canvasNode ? (
        <>
          <div className="mt-4 md:hidden">
            <LayerDemoBreadcrumb
              nodes={showingShowcase ? showcaseBreadcrumbs : breadcrumbs}
              currentNodeId={visibleSession.currentNodeId}
              disabled={Boolean(visibleActiveTransition)}
              variant="mobile"
              onNavigate={showingShowcase ? navigateShowcaseNode : navigateNode}
            />
          </div>
          <div className="mt-5 hidden md:block">
            <LayerDemoBreadcrumb
              nodes={showingShowcase ? showcaseBreadcrumbs : breadcrumbs}
              currentNodeId={visibleSession.currentNodeId}
              disabled={Boolean(visibleActiveTransition)}
              onNavigate={showingShowcase ? navigateShowcaseNode : navigateNode}
            />
          </div>
        </>
      ) : null}

      {error ? (
        <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {!error && sessionStatusHint ? (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {sessionStatusHint}
        </div>
      ) : null}

      <div className="mt-5">
        <div className="min-w-0">
          <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0f172a]">
                {sectionTitle}
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#6d7680]">
                {sectionDescription}
              </p>
            </div>
            {canvasNode ? (
              <div className="flex shrink-0 items-center gap-2">
                <div className="hidden items-center gap-2 rounded-full border border-[#d8ebf4] bg-white/72 px-3 py-1.5 text-xs text-[#60717b] md:flex">
                  <MousePointerClick className="h-3.5 w-3.5 text-[#0ea5e9]" />
                  <span>{currentHotspotCount} 个可点物品</span>
                  <span className="text-[#c5d5de]">/</span>
                  <span>{currentNodeCount} 层页面</span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="relative">
            {canvasNode ? (
              <button
                type="button"
                className="absolute right-3 top-3 z-30 inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0f172a]/92 px-3 text-xs font-semibold text-white shadow-[0_16px_34px_-22px_rgba(15,23,42,0.8)] backdrop-blur transition hover:bg-[#243244] md:right-4 md:top-4 md:h-10 md:px-4"
                onClick={openStudyPage}
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>进入互动单词卡</span>
              </button>
            ) : null}

            <LayerDemoCanvas
              page={canvasNode}
              selectedHotspotId={visibleSelectedHotspotId}
              motionEnabled
              clickMode="drill"
              interactionStyle="clean"
              interactionLayout={isDesktopLayout ? "floating-panel" : "event-only"}
              mobileSheetVisible={mobileSheetVisible}
              mobileSheetHeight={mobileSheetHeight}
              doubleClickToDrill={false}
              activeDrillHotspotId={activeDrillHotspotId}
              globalInteractionLocked={transitionPlaying}
              activeTransition={visibleActiveTransition}
              activeTransitionHotspot={visibleActiveTransitionHotspot}
              activeTrackSet={visibleActiveTrackSet}
              hoveredHotspotId={visibleHoveredHotspotId}
              onSelectHotspot={handleVisibleSelectHotspot}
              onHoverHotspot={handleVisibleHoverHotspot}
              onDrillHotspot={handleVisibleDrillHotspot}
              onOpenMobileSheet={handleMobileOpenHotspot}
              onCanvasBackgroundClick={() => setMobileSheetMode("none")}
              onTransitionEnded={finishVisibleTransition}
              onTransitionCancel={cancelVisibleTransition}
            />

            {showShowcaseTeachingOverlay ? (
              <div
                className="pointer-events-auto absolute left-2 top-2 z-30 max-w-[13.5rem] rounded-xl border border-white/80 bg-white/88 px-2.5 py-2 text-left shadow-[0_14px_32px_-26px_rgba(15,23,42,0.35)] backdrop-blur md:left-5 md:top-5 md:max-w-xs md:rounded-2xl md:p-3"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerMove={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start gap-1.5 md:gap-2">
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e0f5ff] text-[#0ea5e9] md:h-8 md:w-8">
                    <MousePointerClick className="h-3.5 w-3.5 md:h-4 md:w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold leading-4 text-[#0f172a] md:text-xs">
                      先点图里的英文标签
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-[#6d7680] md:mt-1 md:text-[11px] md:leading-5">
                      看中文解释和例句，再点进入细节页体验转场。
                    </div>
                    <div className="mt-1.5 hidden flex-wrap gap-1.5 text-[10px] text-[#60717b] sm:flex">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f8fb] px-2 py-0.5 md:py-1">
                        <Volume2 className="h-3 w-3" />
                        发音
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f8fb] px-2 py-0.5 md:py-1">
                        <PlayCircle className="h-3 w-3" />
                        转场
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="-mr-1 -mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#6d7680] transition hover:bg-[#edf9ff] hover:text-[#0f172a] md:h-7 md:w-7"
                    onClick={(event) => {
                      event.stopPropagation()
                      setShowShowcaseGuide(false)
                    }}
                    aria-label="关闭示例引导"
                  >
                    <X className="h-3 w-3 md:h-3.5 md:w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}

            {showGeneratingOverlay ? (
              <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center rounded-[1.35rem] bg-white/58 p-4 backdrop-blur-[2px] md:rounded-3xl">
                <div className="pointer-events-auto max-w-sm rounded-2xl border border-[#cdeaf6] bg-white/92 px-4 py-3 text-center shadow-[0_22px_58px_-36px_rgba(14,116,144,0.78)]">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#e0f5ff] text-[#0ea5e9]">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                <div className="mt-2 text-sm font-semibold text-[#0f172a]">
                    {session?.openFlipbookStatus === "root_ready"
                      ? "根页已可学习，正在补充后续增强"
                      : "正在生成你的互动图解书"}
                  </div>
                  <div className="mt-1 text-xs leading-5 text-[#6d7680]">
                    {session?.openFlipbookStatus === "root_ready"
                      ? "你已经可以开始点击学习，后台会继续补充精准描边和动效。"
                      : "示例会保留在这里，生成完成后会自动切换成你的结果。"}
                  </div>
                  {activeJobMessage ? (
                    <div className="mt-2 rounded-full bg-[#f1f8fb] px-3 py-1 text-[11px] text-[#60717b]">
                      {activeJobMessage}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {showingShowcase && showcaseExamples.length > 1 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {showcaseExamples.map((example) => {
                const active = example.nodeId === showcaseSession.currentNodeId
                return (
                  <button
                    key={example.nodeId}
                    type="button"
                    className={
                      active
                        ? "group grid w-[12.5rem] shrink-0 grid-cols-[4.5rem_minmax(0,1fr)] gap-2 rounded-2xl border border-[#7dd3fc] bg-white p-2 text-left shadow-[0_14px_36px_-30px_rgba(14,116,144,0.9)]"
                        : "group grid w-[12.5rem] shrink-0 grid-cols-[4.5rem_minmax(0,1fr)] gap-2 rounded-2xl border border-[#d8ebf4] bg-white/70 p-2 text-left transition hover:border-[#a7dcff] hover:bg-white"
                    }
                    onClick={() => selectShowcaseExample(example.nodeId)}
                  >
                    <span className="relative h-14 overflow-hidden rounded-xl border border-[#e3eef4] bg-[#edf9ff]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={example.imageUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[#0f172a]">
                        {example.depth === 0 ? "示例首页" : example.title}
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-[11px] text-[#6d7680]">
                        <Layers3 className="h-3 w-3" />
                        {example.hotspotCount} 个标签
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      </div>

      <LayerDemoMobileWordSheet
        page={canvasNode}
        mode={mobileSheetMode}
        hotspotId={mobileSheetHotspotId}
        selectedHotspotId={visibleSelectedHotspotId}
        activeDrillHotspotId={activeDrillHotspotId}
        drillCostText={drillCostText}
        globalInteractionLocked={transitionPlaying}
        onClose={() => setMobileSheetMode("none")}
        onBackToList={() => setMobileSheetMode("word_list")}
        onShowDetailHotspot={handleMobileOpenHotspot}
        onDrillHotspot={handleVisibleDrillHotspot}
      />

      {currentNode ? (
        <details className="hidden rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm md:block">
          <summary className="cursor-pointer text-sm font-medium text-foreground">
            调试信息
          </summary>
          <div className="mt-3 grid gap-2 md:grid-cols-7">
            <div>
              <span className="font-medium text-foreground">Node</span>
              <p>{currentNode.title}</p>
            </div>
            <div>
              <span className="font-medium text-foreground">Depth</span>
              <p>{currentNode.depth}/{session?.maxDepth ?? 3}</p>
            </div>
            <div>
              <span className="font-medium text-foreground">Hotspots</span>
              <p>
                {currentNode.diagnostics.filteredHotspotCount}/
                {currentNode.diagnostics.rawHotspotCount}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Masks</span>
              <p>
                {currentNode.diagnostics.autoLabel
                  ? `${currentNode.diagnostics.autoLabel.maskCount}/${currentNode.diagnostics.autoLabel.requestedHotspotCount}`
                  : "off"}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Transition</span>
              <p>
                {activeTransition
                  ? `${activeTransition.provider} · ${activeTransition.status}`
                  : "none"}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Track</span>
              <p>
                {activeTrackSet
                  ? `${activeTrackSet.diagnostics.provider} · ${activeTrackSet.frameCount}f`
                  : "none"}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Acceptance</span>
              <p>
                {currentNode.acceptanceReport
                  ? `${currentNode.acceptanceReport.accepted ? "pass" : "guard"} · ${Math.round(currentNode.acceptanceReport.score * 100)}`
                  : "pending"}
              </p>
            </div>
          </div>
          {currentNode.acceptanceReport?.warnings.length ? (
            <p className="mt-3 break-words">
              Acceptance: {currentNode.acceptanceReport.warnings.join(" / ")}
            </p>
          ) : null}
          {currentNode.diagnostics.warnings.length ? (
            <p className="mt-3 break-words">
              Warnings: {currentNode.diagnostics.warnings.join(" / ")}
            </p>
          ) : null}
        </details>
      ) : null}
    </section>
  )
}
