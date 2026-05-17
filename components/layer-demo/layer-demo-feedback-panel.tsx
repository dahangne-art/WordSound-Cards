"use client"

import { ArrowRight, Loader2, Volume2 } from "lucide-react"

import { playOpenFlipbookAudio } from "@/components/openflipbook/openflipbook-audio"
import { Button } from "@/components/ui/button"
import type { LayerDemoHotspot, LayerDemoPage } from "@/types/layer-demo"

type LayerDemoFeedbackPanelProps = {
  page: LayerDemoPage | null
  selectedHotspot: LayerDemoHotspot | null
  depth?: number
  maxDepth?: number
  drillBusy?: boolean
  onDrillHotspot?: (hotspot: LayerDemoHotspot) => void
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`
}

function formatDecimal(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-"
  return value.toFixed(2)
}

function statusLabel(status: LayerDemoHotspot["status"]) {
  if (status === "mask_generated") return "已分割"
  if (status === "mask_failed") return "分割失败"
  if (status === "grounding_failed") return "定位回退"
  return "矩形回退"
}

function playPronunciation(text: string) {
  if (!text.trim()) return
  playOpenFlipbookAudio(text)
}

export function LayerDemoFeedbackPanel({
  page,
  selectedHotspot,
  depth = 0,
  maxDepth = 3,
  drillBusy = false,
  onDrillHotspot,
}: LayerDemoFeedbackPanelProps) {
  if (!page) {
    return (
      <aside className="rounded-lg border border-border bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-foreground">点击反馈</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          生成后，鼠标移到图中热点会高亮；点击任意热点，这里会显示对应的英语句子和下一页 prompt。
        </p>
      </aside>
    )
  }

  if (!selectedHotspot) {
    const hasNoHotspots = page.hotspots.length === 0

    return (
      <aside className="rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-foreground">
            {hasNoHotspots ? "自动分层失败" : "等待选择热点"}
          </p>
          <span className="rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground">
            {page.hotspots.length} 个热点
          </span>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {hasNoHotspots
            ? "图片已生成，但这次没有得到可用热点。可以换一个更具体的场景或重新生成。"
            : "点击图中的高亮区域，查看对象、句子、中文解释和下一页学习方向。"}
        </p>
        {page.diagnostics.warnings.length ? (
          <div className="mt-4 rounded-md bg-secondary px-3 py-2 text-xs leading-5 text-muted-foreground">
            {page.diagnostics.warnings.join(" / ")}
          </div>
        ) : null}
      </aside>
    )
  }

  const detail = selectedHotspot.detail
  const depthReached = depth >= maxDepth

  return (
    <aside className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-serif text-2xl font-semibold leading-tight text-foreground">
            {selectedHotspot.label}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {selectedHotspot.zhLabel}
          </p>
        </div>
        <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
          {formatPercent(selectedHotspot.confidence)}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Sentence
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => playPronunciation(selectedHotspot.label)}
            >
              <Volume2 className="h-4 w-4" />
              播放
            </Button>
          </div>
          <p className="rounded-md bg-secondary px-3 py-3 text-sm leading-6 text-foreground">
            {selectedHotspot.sentence}
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {selectedHotspot.zh}
          </p>
        </section>

        <section>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Detail
          </p>
          {detail ? (
            <div className="space-y-3 rounded-md border border-border bg-background px-3 py-3 text-sm leading-6">
              <div>
                <p className="font-medium text-foreground">{detail.title}</p>
                <p className="mt-1 text-muted-foreground">{detail.summary}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Use Case
                </p>
                <p className="mt-1 text-muted-foreground">{detail.useCase}</p>
              </div>
              {detail.vocabulary.length ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Vocabulary
                  </p>
                  {detail.vocabulary.map((item) => (
                    <div key={`${item.word}-${item.example}`} className="rounded-md bg-secondary px-2 py-2">
                      <p className="font-medium text-foreground">
                        {item.word}
                        {item.phonetic ? (
                          <span className="ml-2 font-normal text-muted-foreground">
                            {item.phonetic}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">{item.zh}</p>
                      <p className="mt-1 text-xs leading-5 text-foreground">
                        {item.example}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
              {detail.detailBullets.length ? (
                <ul className="space-y-1 text-xs leading-5 text-muted-foreground">
                  {detail.detailBullets.map((item) => (
                    <li key={item}>- {item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="rounded-md border border-border bg-background px-3 py-3 text-xs leading-5 text-muted-foreground">
              {selectedHotspot.nextPrompt}
            </p>
          )}
        </section>

        <section className="space-y-2">
          <Button
            type="button"
            className="w-full"
            disabled={!onDrillHotspot || drillBusy || depthReached}
            onClick={() => onDrillHotspot?.(selectedHotspot)}
          >
            {drillBusy || selectedHotspot.drill?.state === "generating_child" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            {depthReached
              ? "已到最深层"
              : drillBusy
                ? "正在进入细节"
                : `进入细节：${detail?.nextPageTitle ?? selectedHotspot.label}`}
          </Button>
          {selectedHotspot.drill?.state === "failed" ? (
            <p className="text-xs leading-5 text-destructive">
              {selectedHotspot.drill.error ?? "细节生成失败，可以重试。"}
            </p>
          ) : null}
        </section>

        <section className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">Grounding</p>
            <p className="mt-1 break-words">
              {selectedHotspot.grounding?.source ?? "gpt_vision_bbox"}
            </p>
          </div>
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">Status</p>
            <p className="mt-1">{statusLabel(selectedHotspot.status)}</p>
          </div>
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">Mask</p>
            <p className="mt-1">
              {selectedHotspot.mask
                ? `${selectedHotspot.mask.source} · ${formatPercent(
                    selectedHotspot.mask.areaRatio,
                  )}`
                : "bbox fallback"}
            </p>
          </div>
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">Score</p>
            <p className="mt-1">
              {selectedHotspot.mask
                ? `${formatDecimal(selectedHotspot.mask.score)} · c${selectedHotspot.mask.componentCount ?? "-"}`
                : selectedHotspot.fallbackReason ?? "-"}
            </p>
          </div>
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">BBox</p>
            <p className="mt-1">
              {formatPercent(selectedHotspot.bbox.x)},{" "}
              {formatPercent(selectedHotspot.bbox.y)}
            </p>
          </div>
          <div className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">Fallback</p>
            <p className="mt-1 break-words">
              {selectedHotspot.fallbackReason ??
                selectedHotspot.mask?.quality?.rejectionReason ??
                "none"}
            </p>
          </div>
        </section>

        {selectedHotspot.reason ? (
          <section>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Reason
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              {selectedHotspot.reason}
            </p>
          </section>
        ) : null}
      </div>
    </aside>
  )
}
