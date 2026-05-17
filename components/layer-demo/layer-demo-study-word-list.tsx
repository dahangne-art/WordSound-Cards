"use client"

import {
  type MouseEvent,
  type PointerEvent,
  useRef,
} from "react"
import {
  ArrowRight,
  ChevronDown,
  Film,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react"

import {
  getLayerDemoHotspotDrillAccessState,
  getLayerDemoHotspotDrillActionLabel,
  getLayerDemoHotspotDisplay,
  isLayerDemoHotspotDrillBusy,
  type LayerDemoDrillAccessState,
} from "@/components/layer-demo/layer-demo-study-utils"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
} from "@/types/layer-demo"

type LayerDemoStudyWordListProps = {
  session?: LayerDemoFlipbookSession
  node: LayerDemoNode
  activeHotspotId?: string | null
  expandedHotspotId?: string | null
  activeDrillHotspotId?: string | null
  activeTransitionHotspotId?: string | null
  drillCostText: string
  transitionCostText?: string
  globalInteractionLocked?: boolean
  canGenerate?: boolean
  variant?: "default" | "mobile" | "rotated"
  onWordClick: (hotspot: LayerDemoHotspot) => void
  onToggleExpand: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot: (hotspot: LayerDemoHotspot) => void
  onGenerateTransition?: (hotspot: LayerDemoHotspot) => void
  onPlayText: (text: string) => void
  onClose?: () => void
}

export function LayerDemoStudyWordList({
  session,
  node,
  activeHotspotId,
  expandedHotspotId,
  activeDrillHotspotId,
  activeTransitionHotspotId,
  drillCostText,
  transitionCostText = "50积分",
  globalInteractionLocked,
  canGenerate = false,
  variant = "default",
  onWordClick,
  onToggleExpand,
  onDrillHotspot,
  onGenerateTransition,
  onPlayText,
  onClose,
}: LayerDemoStudyWordListProps) {
  const skipNextControlClickRef = useRef(false)

  function runControlAction(
    event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    event.preventDefault()
    event.stopPropagation()
    action()
  }

  function runPointerControlAction(
    event: PointerEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    if (event.pointerType === "mouse") return
    skipNextControlClickRef.current = true
    runControlAction(event, action)
    window.setTimeout(() => {
      skipNextControlClickRef.current = false
    }, 400)
  }

  function runClickControlAction(
    event: MouseEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    if (skipNextControlClickRef.current) {
      skipNextControlClickRef.current = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    runControlAction(event, action)
  }

  return (
    <section
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden border border-white/82 bg-white/92 shadow-[0_24px_70px_-52px_rgba(15,23,42,0.42)] backdrop-blur",
        variant === "rotated" ? "rounded-[1rem]" : "rounded-[1.25rem]",
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-3 border-b border-[#e4edf3]",
          variant === "rotated" ? "px-3 py-2.5" : "px-4 py-3",
        )}
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#0f172a]">本页单词</h2>
          <p className="mt-0.5 text-xs text-[#6d7680]">
            {node.hotspots.length > 0
              ? `${node.hotspots.length} 个可播放标签`
              : "暂无可播放标签"}
          </p>
        </div>
        <span className="rounded-full bg-[#eef8fc] px-2.5 py-1 text-xs font-medium text-[#1681ad]">
          点词播放
        </span>
        {onClose ? (
          <button
            type="button"
            aria-label="关闭单词列表"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eef8fc] text-[#60717b] transition hover:bg-[#d9f1fb] hover:text-[#0f172a]"
            onClick={(event) => runClickControlAction(event, onClose)}
            onPointerDown={(event) => runPointerControlAction(event, onClose)}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {node.hotspots.length > 0 ? (
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
            variant === "rotated" ? "px-2 py-2" : "px-3 py-2",
          )}
        >
          {node.hotspots.map((hotspot) => {
            const display = getLayerDemoHotspotDisplay(hotspot)
            const active = activeHotspotId === hotspot.id
            const expanded = expandedHotspotId === hotspot.id
            const busy =
              activeDrillHotspotId === hotspot.id ||
              isLayerDemoHotspotDrillBusy(hotspot)
            const transitionBusy = activeTransitionHotspotId === hotspot.id
            const hasChildNode = Boolean(
              hotspot.drill?.childNodeId &&
                (session?.nodes[hotspot.drill.childNodeId] ||
                  node.childNodeIds.includes(hotspot.drill.childNodeId)),
            )
            const hasTransition = Boolean(hotspot.drill?.transitionId)
            const drillAccessState = getLayerDemoHotspotDrillAccessState({
              hotspot,
              node,
              hasChildNode,
              canGenerate,
            })
            const drillButtonLabel = getLayerDemoHotspotDrillActionLabel({
              hotspot,
              node,
              drillCostText,
              accessState: drillAccessState,
              hasChildNode,
            })
            const drillDisabled =
              Boolean(globalInteractionLocked) ||
              busy
            const transitionDisabled =
              Boolean(globalInteractionLocked) ||
              transitionBusy ||
              busy ||
              !hasChildNode ||
              !onGenerateTransition ||
              !canGenerate

            return (
              <article
                key={hotspot.id}
                data-layer-demo-study-word-id={hotspot.id}
                className={cn(
                  "mb-2 overflow-hidden rounded-[1rem] border transition",
                  active
                    ? "border-[#0f172a] bg-[#f8fbfd]"
                    : "border-[#e4edf3] bg-white",
                )}
              >
                <div className="flex items-stretch">
                  <button
                    type="button"
                    className={cn(
                      "group flex min-w-0 flex-1 items-center gap-3 text-left transition hover:bg-[#f5fbfe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a]",
                      variant === "rotated" ? "px-3 py-2.5" : "px-3 py-3",
                    )}
                    onClick={() => onWordClick(hotspot)}
                    aria-label={`播放 ${display.enName} 的发音`}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                        active
                          ? "bg-[#0f172a] text-white"
                          : "bg-[#eef8fc] text-[#1681ad]",
                      )}
                    >
                      <Volume2 className="h-4 w-4" />
                    </span>
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="min-w-0 break-words text-base font-semibold leading-5 text-[#0f172a]">
                          {display.enName}
                        </span>
                        {display.phonetic ? (
                          <span className="break-words font-mono text-xs leading-4 text-[#8a6a3f]">
                            {display.phonetic}
                          </span>
                        ) : null}
                      </span>
                      {display.zhName ? (
                        <span className="break-words text-sm leading-5 text-[#6d7680]">
                          {display.zhName}
                        </span>
                      ) : null}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="flex w-10 shrink-0 items-center justify-center border-l border-[#e4edf3] text-[#60717b] transition hover:bg-[#f5fbfe] hover:text-[#0f172a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a]"
                    aria-label={expanded ? "收起单词详情" : "展开单词详情"}
                    onClick={(event) =>
                      runClickControlAction(event, () => onToggleExpand(hotspot))
                    }
                    onPointerDown={(event) =>
                      runPointerControlAction(event, () =>
                        onToggleExpand(hotspot),
                      )
                    }
                  >
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 transition",
                        expanded ? "rotate-180" : "",
                      )}
                    />
                  </button>
                </div>

                {expanded ? (
                  <div className="border-t border-[#e4edf3] bg-[#fbfdff] px-3 pb-3 pt-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0f172a]">
                        单词详情
                      </span>
                      <button
                        type="button"
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-[#eef8fc] px-2.5 text-[11px] font-medium text-[#60717b] transition hover:bg-[#d9f1fb] hover:text-[#0f172a]"
                        onClick={(event) =>
                          runClickControlAction(event, () =>
                            onToggleExpand(hotspot),
                          )
                        }
                        onPointerDown={(event) =>
                          runPointerControlAction(event, () =>
                            onToggleExpand(hotspot),
                          )
                        }
                      >
                        <X className="h-3.5 w-3.5" />
                        收起
                      </button>
                    </div>
                    <button
                      type="button"
                      className="flex w-full items-start gap-2 rounded-[0.85rem] bg-white px-3 py-2 text-left text-xs leading-5 text-[#0f172a] shadow-sm transition hover:bg-[#f5fbfe]"
                      onClick={() => onPlayText(display.sentence)}
                    >
                      <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1681ad]" />
                      <span className="min-w-0 break-words">
                        {display.sentence}
                      </span>
                    </button>
                    <p className="mt-2 break-words text-xs leading-5 text-[#60717b]">
                      {display.translation}
                    </p>

                    {hotspot.detail?.summary ? (
                      <p className="mt-2 break-words rounded-[0.85rem] border border-[#e4edf3] bg-white/72 px-3 py-2 text-xs leading-5 text-[#60717b]">
                        {hotspot.detail.summary}
                      </p>
                    ) : null}

                    {hotspot.detail?.vocabulary.length ? (
                      <div className="mt-3 grid gap-2">
                        {hotspot.detail.vocabulary.slice(0, 4).map((item) => (
                          <button
                            key={`${hotspot.id}-${item.word}`}
                            type="button"
                            className="flex min-w-0 items-start gap-2 rounded-[0.85rem] border border-[#e4edf3] bg-white px-3 py-2 text-left transition hover:border-[#b7dceb] hover:bg-[#f8fcfe]"
                            onClick={() => onPlayText(item.word)}
                          >
                            <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1681ad]" />
                            <span className="min-w-0 flex-1">
                              <span className="block break-words text-xs font-semibold leading-5 text-[#0f172a]">
                                {item.word}
                              </span>
                              <span className="mt-0.5 block break-words text-[11px] leading-5 text-[#60717b]">
                                {item.meaning || item.zh}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    <div className="mt-3 grid gap-2">
                      <Button
                        type="button"
                        className="h-10 w-full rounded-full bg-[#0f172a] text-sm font-semibold text-white hover:bg-[#243244]"
                        disabled={drillDisabled}
                        onClick={() => onDrillHotspot(hotspot)}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : drillAccessState === "ready" ? (
                          <ArrowRight className="h-4 w-4" />
                        ) : drillAccessState === "visitor-missing" ? (
                          <ArrowRight className="h-4 w-4" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        <span className="min-w-0 break-words leading-5">{drillButtonLabel}</span>
                      </Button>

                      {hasChildNode ? (
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-10 w-full rounded-full text-sm font-semibold"
                          disabled={transitionDisabled || hasTransition}
                          onClick={() => onGenerateTransition?.(hotspot)}
                        >
                          {transitionBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Film className="h-4 w-4" />
                          )}
                          <span className="min-w-0 break-words leading-5">
                            {hasTransition
                              ? "转场视频已准备"
                              : canGenerate
                              ? `生成转场视频 · ${transitionCostText}`
                              : "转场视频暂未生成"}
                          </span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-xs leading-5 text-[#60717b]">
          这页还没有可定位的单词数据。
        </div>
      )}
    </section>
  )
}
