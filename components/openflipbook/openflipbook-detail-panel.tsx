"use client"

import { useEffect } from "react"
import { ArrowLeft, ArrowRight, Loader2, Volume2 } from "lucide-react"

import {
  playOpenFlipbookAudio,
  preloadOpenFlipbookAudio,
} from "@/components/openflipbook/openflipbook-audio"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type {
  OpenFlipbookHotspot,
  OpenFlipbookNode,
  OpenFlipbookTransition,
} from "@/types/openflipbook"

export type OpenFlipbookPanelView = "list" | "detail"

type OpenFlipbookDetailPanelProps = {
  node: OpenFlipbookNode | null
  selectedHotspot: OpenFlipbookHotspot | null
  selectedHotspotId?: string | null
  hoveredHotspotId?: string | null
  panelView?: OpenFlipbookPanelView
  depth?: number
  maxDepth?: number
  drillBusy?: boolean
  transition?: OpenFlipbookTransition | null
  onPanelViewChange?: (view: OpenFlipbookPanelView) => void
  onSelectHotspot?: (hotspot: OpenFlipbookHotspot) => void
  onDrillHotspot?: (hotspot: OpenFlipbookHotspot) => void
}

function hotspotDisplay(hotspot: OpenFlipbookHotspot) {
  const overlay = hotspot.learningOverlay
  const enName = overlay?.enName ?? hotspot.label
  const normalizedName = enName.toLowerCase()
  const vocabulary = hotspot.detail?.vocabulary ?? []
  const matchedVocabulary =
    vocabulary.find((item) => item.word.toLowerCase() === normalizedName) ??
    vocabulary.find((item) => normalizedName.includes(item.word.toLowerCase())) ??
    vocabulary[0]
  return {
    enName,
    zhName: overlay?.zhName ?? hotspot.zhLabel,
    category: overlay?.category ?? hotspot.category ?? "detail",
    phonetic: matchedVocabulary?.phonetic,
    pronunciationText:
      overlay?.pronunciationText ?? hotspot.pronunciationText ?? hotspot.label,
    sentence: overlay?.simpleEnglishSentence ?? hotspot.sentence,
    translation: overlay?.chineseTranslation ?? hotspot.zh,
    contextNote: overlay?.contextNote ?? hotspot.contextNote ?? hotspot.detail?.useCase,
    usefulVocabulary:
      overlay?.usefulVocabulary?.length
        ? overlay.usefulVocabulary
        : hotspot.detail?.vocabulary.map((item) => ({
            word: item.word,
            zh: item.meaning ?? item.zh,
            example: item.example,
          })) ?? [],
    detailBullets:
      overlay?.detailBullets?.length
        ? overlay.detailBullets
        : hotspot.detail?.detailBullets ?? [],
    nextPageTitle:
      overlay?.nextPageTitle ?? hotspot.detail?.nextPageTitle ?? hotspot.label,
  }
}

function collectHotspotAudioTexts(hotspots: OpenFlipbookHotspot[]) {
  const texts: string[] = []
  for (const hotspot of hotspots) {
    const display = hotspotDisplay(hotspot)
    texts.push(display.pronunciationText)
    texts.push(display.sentence)
    for (const item of display.usefulVocabulary) {
      texts.push(item.word)
      if (item.example) texts.push(item.example)
    }
  }
  return texts
}

function HotspotList(input: {
  node: OpenFlipbookNode
  selectedHotspotId?: string | null
  hoveredHotspotId?: string | null
  onOpenHotspotDetail?: (hotspot: OpenFlipbookHotspot) => void
}) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">{input.node.title}</p>
        <span className="rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground">
          {input.node.hotspots.length} 个对象
        </span>
      </div>
      {input.node.hotspots.length ? (
        <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {input.node.hotspots.map((hotspot) => {
            const display = hotspotDisplay(hotspot)
            const selected = input.selectedHotspotId === hotspot.id
            const hovered = input.hoveredHotspotId === hotspot.id
            return (
              <button
                key={hotspot.id}
                type="button"
                className={cn(
                  "relative flex w-full items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 pl-4 text-left text-sm transition",
                  "hover:border-primary/30 hover:bg-secondary",
                  selected
                    ? "border-primary/40 bg-primary/10"
                    : hovered
                      ? "border-primary/30 bg-secondary"
                      : "border-border",
                )}
                onClick={() => input.onOpenHotspotDetail?.(hotspot)}
              >
                {selected ? (
                  <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary" />
                ) : null}
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">
                    {display.enName}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {display.zhName}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          当前页面还没有可用对象。可以换一个更具体的主题重新生成。
        </p>
      )}
    </section>
  )
}

function HotspotDetail(input: {
  hotspot: OpenFlipbookHotspot
  depth: number
  maxDepth: number
  drillBusy: boolean
  onBackToList?: () => void
  onDrillHotspot?: (hotspot: OpenFlipbookHotspot) => void
}) {
  const detail = input.hotspot.learning ?? input.hotspot.detail
  const display = hotspotDisplay(input.hotspot)
  const overlay = input.hotspot.learningOverlay
  const depthReached = input.depth + 1 >= input.maxDepth

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 px-2"
          onClick={input.onBackToList}
        >
          <ArrowLeft className="h-4 w-4" />
          返回
        </Button>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          单词详解
        </p>
      </div>

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words font-serif text-2xl font-semibold leading-tight text-foreground">
              {display.enName}
            </p>
            <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
              <span className="shrink-0">{display.zhName}</span>
              {display.phonetic ? (
                <span className="font-mono">
                  {display.phonetic}
                </span>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={`播放 ${display.enName}`}
            onClick={() => playOpenFlipbookAudio(display.pronunciationText)}
          >
            <Volume2 className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-5 space-y-4">
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Sentence
              </p>
            </div>
            <button
              type="button"
              aria-label={`播放句子 ${display.sentence}`}
              className="flex w-full items-start gap-2 rounded-md bg-secondary px-3 py-3 text-left text-sm leading-6 text-foreground transition hover:bg-primary/10"
              onClick={() => playOpenFlipbookAudio(display.sentence)}
            >
              <Volume2 className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{display.sentence}</span>
            </button>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {display.translation}
            </p>
          </section>

          {detail ? (
            <section className="space-y-2 rounded-md border border-border bg-background px-3 py-3 text-sm leading-6">
              <p className="font-medium text-foreground">{detail.title}</p>
              <p className="text-muted-foreground">{detail.summary}</p>
              <p className="text-muted-foreground">{detail.useCase}</p>
            </section>
          ) : display.contextNote ? (
            <section className="rounded-md border border-border bg-background px-3 py-3 text-sm leading-6">
              <p className="text-muted-foreground">{display.contextNote}</p>
            </section>
          ) : null}

          {display.usefulVocabulary.length ? (
            <section className="space-y-2 rounded-md border border-border bg-background px-3 py-3 text-sm leading-6">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                相关表达
              </p>
              {display.usefulVocabulary.slice(0, 4).map((item) => (
                <div key={`${item.word}-${item.zh}`} className="rounded-md bg-secondary px-2 py-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium text-foreground transition hover:text-primary"
                    aria-label={`播放单词 ${item.word}`}
                    onClick={() => playOpenFlipbookAudio(item.word)}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {item.word}
                  </button>
                  <p className="text-xs text-muted-foreground">{item.zh}</p>
                  {item.example ? (
                    <button
                      type="button"
                      className="mt-1 block text-left text-xs leading-5 text-foreground transition hover:text-primary"
                      aria-label={`播放例句 ${item.example}`}
                      onClick={() => playOpenFlipbookAudio(item.example ?? "")}
                    >
                      {item.example}
                    </button>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}

          {display.detailBullets.length ? (
            <section className="rounded-md border border-border bg-background px-3 py-3 text-sm leading-6">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                记忆要点
              </p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {display.detailBullets.slice(0, 4).map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-2">
            <Button
              type="button"
              className="w-full"
              disabled={!input.onDrillHotspot || input.drillBusy || depthReached}
              onClick={() => input.onDrillHotspot?.(input.hotspot)}
            >
              {input.drillBusy || input.hotspot.drill?.state === "generating_child" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {depthReached
                ? "已到最深层"
                : input.drillBusy
                  ? "正在生成下一层"
                  : `进入细节：${overlay?.nextPageTitle ?? detail?.nextPageTitle ?? input.hotspot.label}`}
            </Button>
            {input.hotspot.drill?.state === "failed" ? (
              <p className="text-xs leading-5 text-destructive">
                {input.hotspot.drill.error ?? "细节生成失败，可以重试。"}
              </p>
            ) : null}
          </section>
        </div>
      </div>
    </section>
  )
}

export function OpenFlipbookDetailPanel({
  node,
  selectedHotspot,
  selectedHotspotId,
  hoveredHotspotId,
  panelView = "list",
  depth = 0,
  maxDepth = 3,
  drillBusy = false,
  transition,
  onPanelViewChange,
  onSelectHotspot,
  onDrillHotspot,
}: OpenFlipbookDetailPanelProps) {
  void transition

  useEffect(() => {
    if (!node?.hotspots.length) return
    preloadOpenFlipbookAudio(collectHotspotAudioTexts(node.hotspots))
  }, [node?.id, node?.hotspots])

  if (!node) {
    return (
      <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-foreground">OpenFlipbook</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          输入任意主题后，系统会先生成漂亮视觉页面，再识别页面内容，把英语学习信息放到这里。
        </p>
      </aside>
    )
  }

  const visibleView: OpenFlipbookPanelView =
    panelView === "detail" && selectedHotspot ? "detail" : "list"

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card p-5 shadow-sm">
      {visibleView === "detail" && selectedHotspot ? (
        <HotspotDetail
          hotspot={selectedHotspot}
          depth={depth}
          maxDepth={maxDepth}
          drillBusy={drillBusy}
          onBackToList={() => onPanelViewChange?.("list")}
          onDrillHotspot={onDrillHotspot}
        />
      ) : (
        <HotspotList
          node={node}
          selectedHotspotId={selectedHotspotId}
          hoveredHotspotId={hoveredHotspotId}
          onOpenHotspotDetail={(hotspot) => {
            onSelectHotspot?.(hotspot)
            onPanelViewChange?.("detail")
          }}
        />
      )}
    </aside>
  )
}
