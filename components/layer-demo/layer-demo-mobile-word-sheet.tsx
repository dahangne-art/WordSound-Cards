"use client"

import { useEffect } from "react"
import {
  ArrowLeft,
  ArrowRight,
  ListChecks,
  Loader2,
  Volume2,
  X,
} from "lucide-react"

import {
  collectLayerDemoHotspotAudioTexts,
  getLayerDemoHotspotDisplay,
  isLayerDemoHotspotDrillBusy,
} from "@/components/layer-demo/layer-demo-study-utils"
import {
  playOpenFlipbookAudio,
  preloadOpenFlipbookAudio,
} from "@/components/openflipbook/openflipbook-audio"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { LayerDemoHotspot, LayerDemoPage } from "@/types/layer-demo"

export type LayerDemoMobileSheetMode = "none" | "word_list" | "word_detail"

type LayerDemoMobileWordSheetProps = {
  page: LayerDemoPage | null
  mode: LayerDemoMobileSheetMode
  hotspotId: string | null
  selectedHotspotId?: string | null
  activeDrillHotspotId?: string | null
  drillCostText?: string
  globalInteractionLocked?: boolean
  onClose: () => void
  onBackToList: () => void
  onShowDetailHotspot: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot?: (hotspot: LayerDemoHotspot) => void
}

function hotspotDrillButtonLabel(hotspot: LayerDemoHotspot) {
  if (hotspot.drill?.state === "queued") return "细节页排队中"
  if (hotspot.drill?.state === "generating" || hotspot.drill?.state === "generating_child") {
    return "细节页生成中"
  }
  if (hotspot.drill?.state === "generating_transition") return "转场生成中"
  if (hotspot.drill?.state === "tracking_transition") return "轮廓准备中"
  if (hotspot.drill?.state === "failed") return "重新生成细节页"
  if (hotspot.drill?.state === "ready" && hotspot.drill.transitionId) {
    return "播放转场进入"
  }
  return "进入细节页"
}

export function LayerDemoMobileWordSheet({
  page,
  mode,
  hotspotId,
  selectedHotspotId,
  activeDrillHotspotId,
  drillCostText,
  globalInteractionLocked,
  onClose,
  onBackToList,
  onShowDetailHotspot,
  onDrillHotspot,
}: LayerDemoMobileWordSheetProps) {
  useEffect(() => {
    if (!page?.hotspots.length) return
    preloadOpenFlipbookAudio(collectLayerDemoHotspotAudioTexts(page.hotspots))
  }, [page?.id, page?.hotspots])

  if (!page || mode === "none") return null

  const detailHotspot =
    page.hotspots.find((hotspot) => hotspot.id === hotspotId) ?? null
  const detailDisplay = detailHotspot
    ? getLayerDemoHotspotDisplay(detailHotspot)
    : null
  const detailHotspotBusy = detailHotspot
    ? isLayerDemoHotspotDrillBusy(detailHotspot) ||
      activeDrillHotspotId === detailHotspot.id
    : false
  const detailDrillDisabled =
    !detailHotspot ||
    !onDrillHotspot ||
    Boolean(globalInteractionLocked) ||
    detailHotspotBusy
  const title =
    "title" in page && typeof page.title === "string"
      ? page.title
      : page.userPrompt || "当前学习页"

  return (
    <aside
      data-layer-demo-control="true"
      className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:hidden"
      aria-label="单词学习面板"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="mx-auto max-h-[min(46vh,22rem)] max-w-[32rem] overflow-hidden rounded-[1.35rem] border border-[#eadcc7] bg-[#fffaf1]/96 shadow-[0_-20px_58px_-34px_rgba(44,33,25,0.8)] backdrop-blur-xl">
        <div className="flex items-center justify-center pt-2">
          <span className="h-1 w-10 rounded-full bg-[#d9c8aa]" aria-hidden="true" />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#8a6a3f]">
              {mode === "word_list" ? "本页单词" : "点物品学单词"}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-[#211c16]">
              {mode === "word_list" ? title : detailDisplay?.enName ?? title}
            </p>
          </div>
          <button
            type="button"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/80 text-[#74675a] shadow-sm transition hover:text-[#211c16]"
            aria-label="关闭单词面板"
            onClick={(event) => {
              event.stopPropagation()
              onClose()
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[calc(min(46vh,22rem)-4.75rem)] overflow-y-auto px-4 pb-4">
          {mode === "word_detail" && detailHotspot && detailDisplay ? (
            <div>
              {page.hotspots.length > 1 ? (
                <button
                  type="button"
                  className="mb-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-white/74 px-3 text-xs font-medium text-[#74675a] transition hover:text-[#211c16]"
                  onClick={(event) => {
                    event.stopPropagation()
                    onBackToList()
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回单词列表
                </button>
              ) : null}

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-lg font-semibold leading-6 text-[#211c16]">
                    {detailDisplay.enName}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[#74675a]">
                    <span>{detailDisplay.zhName}</span>
                    {detailDisplay.phonetic ? (
                      <span className="font-mono">{detailDisplay.phonetic}</span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e45116] text-white shadow-[0_14px_30px_-22px_rgba(228,81,22,0.95)]"
                  aria-label={`播放 ${detailDisplay.enName}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    playOpenFlipbookAudio(detailDisplay.pronunciationText)
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                className="mt-3 flex w-full items-start gap-2 rounded-2xl bg-white/78 px-3 py-2.5 text-left text-xs leading-5 text-[#211c16] shadow-sm transition hover:bg-white"
                aria-label={`播放句子 ${detailDisplay.sentence}`}
                onClick={(event) => {
                  event.stopPropagation()
                  playOpenFlipbookAudio(detailDisplay.sentence)
                }}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8a6a3f]" />
                <span>{detailDisplay.sentence}</span>
              </button>
              <p className="mt-2 text-xs leading-5 text-[#74675a]">
                {detailDisplay.translation}
              </p>

              {detailHotspot.detail ? (
                <section className="mt-3 rounded-2xl border border-[#eadcc7] bg-white/68 px-3 py-2 text-xs leading-5">
                  <p className="font-medium text-[#211c16]">
                    {detailHotspot.detail.title}
                  </p>
                  <p className="mt-1 line-clamp-3 text-[#74675a]">
                    {detailHotspot.detail.summary}
                  </p>
                </section>
              ) : null}

              {detailHotspot.detail?.vocabulary.length ? (
                <section className="mt-3 space-y-1.5">
                  <p className="text-xs font-medium text-[#8a6a3f]">
                    相关表达
                  </p>
                  {detailHotspot.detail.vocabulary.slice(0, 3).map((item) => (
                    <div
                      key={`${item.word}-${item.example}`}
                      className="rounded-2xl bg-white/68 px-3 py-2 text-xs"
                    >
                      <button
                        type="button"
                        className="inline-flex min-h-8 items-center gap-1.5 font-medium text-[#211c16]"
                        aria-label={`播放单词 ${item.word}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          playOpenFlipbookAudio(item.word)
                        }}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[#8a6a3f]" />
                        {item.word}
                      </button>
                      <p className="text-[#74675a]">{item.meaning ?? item.zh}</p>
                    </div>
                  ))}
                </section>
              ) : null}

              {onDrillHotspot ? (
                <>
                  {drillCostText ? (
                    <p className="mt-3 text-xs text-[#74675a]">{drillCostText}</p>
                  ) : null}
                  <Button
                    type="button"
                    className="mt-2 h-11 w-full rounded-full bg-[#e45116] text-sm font-semibold text-white shadow-[0_18px_42px_-26px_rgba(228,81,22,0.9)] hover:bg-[#c94312]"
                    disabled={detailDrillDisabled}
                    onClick={(event) => {
                      event.stopPropagation()
                      onClose()
                      onDrillHotspot(detailHotspot)
                    }}
                    onDoubleClick={(event) => event.stopPropagation()}
                  >
                    {detailHotspotBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    {hotspotDrillButtonLabel(detailHotspot)}
                  </Button>
                </>
              ) : null}
            </div>
          ) : (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/74 px-3 py-1.5 text-xs font-medium text-[#74675a]">
                  <ListChecks className="h-3.5 w-3.5" />
                  {page.hotspots.length} 个可学物品
                </div>
              </div>
              <div className="space-y-1.5">
                {page.hotspots.map((hotspot) => {
                  const display = getLayerDemoHotspotDisplay(hotspot)
                  const active = selectedHotspotId === hotspot.id
                  return (
                    <div
                      key={hotspot.id}
                      className={cn(
                        "flex items-center gap-2 rounded-2xl px-3 py-2 transition",
                        active ? "bg-[#ffe7d8] text-[#211c16]" : "bg-white/66",
                      )}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={(event) => {
                          event.stopPropagation()
                          onShowDetailHotspot(hotspot)
                        }}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        <span className="block truncate text-sm font-semibold">
                          {display.enName}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[#74675a]">
                          {display.zhName}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/85 text-[#8a6a3f] shadow-sm"
                        aria-label={`播放 ${display.enName}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          playOpenFlipbookAudio(display.pronunciationText)
                        }}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
