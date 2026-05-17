"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, RotateCcw, Sparkles } from "lucide-react"

import { OpenFlipbookBreadcrumb } from "@/components/openflipbook/openflipbook-breadcrumb"
import { OpenFlipbookCanvas } from "@/components/openflipbook/openflipbook-canvas"
import { OpenFlipbookJobStatus } from "@/components/openflipbook/openflipbook-job-status"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type {
  OpenFlipbookDrillResponse,
  OpenFlipbookHotspot,
  OpenFlipbookNode,
  OpenFlipbookSession,
  OpenFlipbookSessionCreateResponse,
  OpenFlipbookTransition,
  OpenFlipbookVideoTrackSet,
  OpenFlipbookJobStatusResponse,
} from "@/types/openflipbook"

type Stage =
  | "idle"
  | "generating_root"
  | "node_ready"
  | "generating_child"
  | "generating_transition"
  | "tracking_transition"
  | "playing_transition"
  | "error"

type ApiEnvelope<T> = T & {
  success?: boolean
  message?: string
  error?: string
}

const DEFAULT_PROMPT = "青岛五一旅游手绘地图：经典地标、海边路线、当地美食和旅行活动"
const PROMPT_MAX_LENGTH = 120

function stageText(stage: Stage) {
  if (stage === "generating_root") return "正在生成 root 场景图、识别对象并生成轮廓"
  if (stage === "generating_child") return "正在生成被点击对象的完整 detail page"
  if (stage === "generating_transition") return "正在用父图和 detail 图生成首尾帧转场"
  if (stage === "tracking_transition") return "正在准备视频轮廓追踪"
  if (stage === "playing_transition") return "正在播放转场，结束后会定格到下一层"
  if (stage === "error") return "当前步骤失败，可以重试或换一个场景"
  if (stage === "node_ready") return "当前层可 hover、click，也可以继续进入细节"
  return "输入任意主题，生成视觉优先、可点击讲解、可逐层进入的英语图解书。"
}

function breadcrumbFor(nodes: Record<string, OpenFlipbookNode>, nodeId: string | null) {
  if (!nodeId) return []
  const result: OpenFlipbookNode[] = []
  let cursor: OpenFlipbookNode | undefined = nodes[nodeId]
  while (cursor) {
    const current: OpenFlipbookNode = cursor
    result.unshift(current)
    cursor = current.parentNodeId
      ? nodes[current.parentNodeId]
      : current.parentId
        ? nodes[current.parentId]
        : undefined
  }
  return result
}

function transitionScore(transition: OpenFlipbookTransition) {
  return (
    (transition.videoUrl ? 20 : 0) +
    (transition.status === "ready" ? 10 : 0) -
    (transition.status === "failed" ? 10 : 0)
  )
}

function pickBestTransition(input: {
  transitions: Record<string, OpenFlipbookTransition>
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

function currentNodeChildren(
  session: OpenFlipbookSession | null,
  node: OpenFlipbookNode | null,
) {
  if (!session || !node) return []
  return Object.values(session.nodes).filter(
    (item) =>
      item.parentNodeId === node.id ||
      item.parentId === node.id,
  )
}

function firstNames(values: Array<{ zhName: string; enName: string }>, limit: number) {
  return values
    .slice(0, limit)
    .map((item) => item.zhName || item.enName)
    .filter(Boolean)
    .join("、")
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function pollJobUntilReady(input: {
  sessionId: string
  jobId: string
  onSession: (session: OpenFlipbookSession) => void
}) {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const response = await fetch(
      `/api/openflipbook/session/${encodeURIComponent(input.sessionId)}/jobs/${encodeURIComponent(input.jobId)}`,
    )
    const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
      OpenFlipbookJobStatusResponse
    >
    if (data.session) input.onSession(data.session)
    if (!response.ok) {
      throw new Error(data.error || data.message || "任务状态读取失败")
    }
    if (data.ready) return data
    await sleep(attempt < 10 ? 2500 : 5000)
  }
  throw new Error("转场生成时间过长，已保留细节页，可稍后刷新查看视频状态")
}

export function OpenFlipbookWorkbench() {
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [session, setSession] = useState<OpenFlipbookSession | null>(null)
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null)
  const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null)
  const [activeTransitionId, setActiveTransitionId] = useState<string | null>(null)
  const [activeTransitionHotspotId, setActiveTransitionHotspotId] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>("idle")
  const [error, setError] = useState("")

  const currentNode = useMemo(() => {
    if (!session) return null
    return session.nodes[session.currentNodeId] ?? null
  }, [session])

  const activeTransition = useMemo(() => {
    if (!session || !activeTransitionId) return null
    return session.transitions[activeTransitionId] ?? null
  }, [activeTransitionId, session])

  const activeTrackSet: OpenFlipbookVideoTrackSet | null = useMemo(() => {
    if (!session || !activeTransitionId) return null
    return session.tracks[activeTransitionId] ?? null
  }, [activeTransitionId, session])

  const activeTransitionHotspot = useMemo(() => {
    if (!currentNode || !activeTransitionHotspotId) return null
    return (
      currentNode.hotspots.find((hotspot) => hotspot.id === activeTransitionHotspotId) ??
      null
    )
  }, [activeTransitionHotspotId, currentNode])

  const breadcrumbs = useMemo(
    () => breadcrumbFor(session?.nodes ?? {}, session?.currentNodeId ?? null),
    [session?.currentNodeId, session?.nodes],
  )
  const children = useMemo(
    () => currentNodeChildren(session, currentNode),
    [currentNode, session],
  )

  const trimmedPrompt = prompt.trim()
  const busy =
    stage === "generating_root" ||
    stage === "generating_child" ||
    stage === "generating_transition" ||
    stage === "tracking_transition" ||
    stage === "playing_transition"
  const canSubmit = Boolean(trimmedPrompt) && !busy

  useEffect(() => {
    if (!session?.id || stage === "idle") return undefined
    let cancelled = false
    const timer = window.setInterval(() => {
      fetch(`/api/openflipbook/session/${encodeURIComponent(session.id)}`)
        .then((response) => response.json())
        .then((data: ApiEnvelope<{ session?: OpenFlipbookSession }>) => {
          if (!cancelled && data.session) setSession(data.session)
        })
        .catch(() => undefined)
    }, stage === "playing_transition" ? 3500 : 7000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [session?.id, stage])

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

    setStage("generating_root")
    setError("")
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)

    try {
      const response = await fetch("/api/openflipbook/session/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: trimmedPrompt,
          maxDepth: 3,
          maxHotspotsPerNode: 5,
          prefetch: true,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        OpenFlipbookSessionCreateResponse
      >
      if (!response.ok) {
        throw new Error(data.error || data.message || "生成失败，请稍后重试")
      }
      if (!data.session || !data.rootNode) {
        throw new Error("接口未返回 session")
      }
      setSession(data.session)
      setSelectedHotspotId(null)
      setStage("node_ready")
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败，请稍后重试")
      setStage("error")
    }
  }

  function reset() {
    setSession(null)
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setError("")
    setStage("idle")
  }

  function handleSelectHotspot(hotspot: OpenFlipbookHotspot) {
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
  }

  async function handleDrillHotspot(hotspot: OpenFlipbookHotspot) {
    if (!session || !currentNode || busy) return
    setError("")
    setStage("generating_child")
    setSelectedHotspotId(hotspot.id)
    setHoveredHotspotId(null)
    setActiveTransitionHotspotId(hotspot.id)

    try {
      const cachedChild = Object.values(session.nodes).find(
        (node) =>
          (node.parentNodeId === currentNode.id || node.parentId === currentNode.id) &&
          node.sourceHotspotId === hotspot.id,
      )
      if (cachedChild) {
        const cachedTransition = pickBestTransition({
          transitions: session.transitions,
          fromNodeId: currentNode.id,
          toNodeId: cachedChild.id,
        })
        if (cachedTransition) {
          setActiveTransitionId(cachedTransition.id)
          setStage("playing_transition")
          return
        }
      }

      setStage("generating_transition")
      const response = await fetch(
        `/api/openflipbook/session/${encodeURIComponent(session.id)}/drill`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            nodeId: currentNode.id,
            hotspotId: hotspot.id,
            options: {
              generateTransition: true,
              trackTransition: true,
            },
          }),
        },
      )
      setStage("tracking_transition")
      const data = (await response.json().catch(() => ({}))) as ApiEnvelope<
        OpenFlipbookDrillResponse
      >
      if (!response.ok) {
        throw new Error(data.error || data.message || "进入细节失败")
      }
      if (!data.session || !data.childNode) {
        throw new Error("接口未返回细节页")
      }
      setSession(data.session)
      const transitionJobId = data.jobs.transitionJobId
      if (data.transition) {
        setActiveTransitionId(data.transition.id)
        setActiveTransitionHotspotId(hotspot.id)
        setStage("playing_transition")
        return
      }
      if (transitionJobId) {
        setStage("generating_transition")
        const jobResult = await pollJobUntilReady({
          sessionId: data.session.id,
          jobId: transitionJobId,
          onSession: setSession,
        })
        if (jobResult.transition && jobResult.transition.status === "ready") {
          setActiveTransitionId(jobResult.transition.id)
          setActiveTransitionHotspotId(hotspot.id)
          setStage("playing_transition")
          return
        }
        setSession(jobResult.session)
        data.session = jobResult.session
      }
      setSession({
        ...data.session,
        currentNodeId: data.childNode.id,
        history: data.session.history.includes(data.childNode.id)
          ? data.session.history
          : [...data.session.history, data.childNode.id],
      })
      setSelectedHotspotId(null)
      setStage("node_ready")
    } catch (err) {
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
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setStage("node_ready")
  }

  function cancelTransition() {
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setHoveredHotspotId(null)
    setStage("node_ready")
  }

  function navigateNode(nodeId: string) {
    if (!session || !session.nodes[nodeId]) return
    const node = session.nodes[nodeId]
    setSession({
      ...session,
      currentNodeId: nodeId,
      history: breadcrumbFor(session.nodes, nodeId).map((item) => item.id),
      activeTransitionId: undefined,
    })
    setSelectedHotspotId(null)
    setHoveredHotspotId(null)
    setActiveTransitionId(null)
    setActiveTransitionHotspotId(null)
    setStage("node_ready")
  }

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 md:py-10">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="rounded-lg border border-border bg-card p-4 shadow-sm md:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-start">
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
                  void generate()
                }
              }}
              maxLength={PROMPT_MAX_LENGTH}
              className="min-h-20 resize-none bg-background text-sm leading-6"
              placeholder="输入任意主题，例如：青岛五一旅游手绘地图、咖啡机结构拆解、人体消化系统图解"
              disabled={busy}
            />
            <div className="flex shrink-0 gap-2 md:flex-col">
              <Button
                type="button"
                onClick={() => void generate()}
                disabled={!canSubmit}
                className="min-w-28"
              >
                {stage === "generating_root" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {stage === "generating_root" ? "生成中" : "生成"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={reset}
                disabled={stage === "generating_root" && !currentNode}
              >
                <RotateCcw className="h-4 w-4" />
                清空
              </Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{stageText(stage)}</span>
            <span>{trimmedPrompt.length}/{PROMPT_MAX_LENGTH}</span>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">OpenFlipbook Workflow</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                先理解主题类型和视觉方向，再生成页面、识别内容、分割轮廓，并把英语学习放到右侧 overlay。
              </p>
              {session?.intentPlan ? (
                <div className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
                  <p>
                    Intent: {session.intentPlan.intentType} · {session.contentPlan?.languageContext ?? "contextual English"}
                  </p>
                  {session.visualBrief?.artStyle ? (
                    <p className="line-clamp-2">
                      Visual: {session.visualBrief.artStyle}
                    </p>
                  ) : null}
                  {session.contentPlan?.mustInclude.length ? (
                    <p className="line-clamp-2">
                      Content: {firstNames(session.contentPlan.mustInclude, 5)}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
              depth {currentNode ? currentNode.depth + 1 : 0}/{session?.maxDepth ?? 3}
            </span>
          </div>
        </div>
      </div>

      {session ? (
        <OpenFlipbookBreadcrumb
          nodes={breadcrumbs}
          currentNodeId={session.currentNodeId}
          disabled={stage === "playing_transition"}
          onNavigate={navigateNode}
        />
      ) : null}

      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="min-w-0">
        <OpenFlipbookCanvas
          node={currentNode}
          selectedHotspotId={selectedHotspotId}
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

      {currentNode ? (
        <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
          <div className="grid gap-2 md:grid-cols-7">
            <div>
              <span className="font-medium text-foreground">Node</span>
              <p className="truncate" title={currentNode.title}>{currentNode.title}</p>
            </div>
            <div>
              <span className="font-medium text-foreground">Intent</span>
              <p>{currentNode.intentType ?? session?.intentPlan?.intentType ?? "custom_scene"}</p>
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
                  : "bbox fallback"}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Children</span>
              <p>{children.length}</p>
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
          </div>
          <div className="mt-3 grid gap-2 border-t border-border pt-3 md:grid-cols-4">
            <div>
              <span className="font-medium text-foreground">Framework</span>
              <p className="truncate" title={session?.promptFrameworkVersion}>
                {session?.promptFrameworkVersion ?? "legacy"}
              </p>
            </div>
            <div>
              <span className="font-medium text-foreground">Loop</span>
              <p>
                {currentNode.loopVideoUrl
                  ? `ready · ${currentNode.loopVideoStatus ?? "ready"}`
                  : currentNode.loopVideoStatus ?? "idle"}
              </p>
            </div>
            <div className="md:col-span-2">
              <span className="font-medium text-foreground">Loop Note</span>
              <p className="break-words">
                {currentNode.loopVideoUrl
                  ? "真实首尾帧 loop mp4 已启用；hover 仍基于静态首帧 mask。"
                  : "没有 loop mp4 时只显示静态图，不做假缩放。"}
              </p>
            </div>
          </div>
          {currentNode.diagnostics.warnings.length ? (
            <p className="mt-3 break-words">
              Warnings: {currentNode.diagnostics.warnings.join(" / ")}
            </p>
          ) : null}
        </div>
      ) : null}

      <OpenFlipbookJobStatus session={session} />
    </section>
  )
}
