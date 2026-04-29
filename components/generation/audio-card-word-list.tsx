"use client"

import { PanelRightClose, Volume2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  getInteractiveWordAudioLabel,
  getInteractiveWordKey,
  type InteractiveDisplayWordPayload,
} from "@/components/generation/interactive-generation-image"
import { cn } from "@/lib/utils"

export function AudioCardWordList({
  words,
  activeWordKey,
  className,
  onClose,
  onWordClick,
}: {
  words: InteractiveDisplayWordPayload[]
  activeWordKey?: string | null
  className?: string
  onClose: () => void
  onWordClick: (word: InteractiveDisplayWordPayload) => void
}) {
  return (
    <aside
      className={cn(
        "flex h-full w-[20rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-[8px] border border-border/70 bg-background/95 shadow-2xl backdrop-blur-md",
        className,
      )}
      aria-label="单词列表"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-tight">单词列表</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {words.length > 0 ? `${words.length} 个可播放单词` : "暂无可播放单词"}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          onClick={onClose}
          aria-label="隐藏单词列表"
          title="隐藏单词列表"
        >
          <PanelRightClose className="h-4 w-4" />
        </Button>
      </div>

      {words.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {words.map((word) => {
            const wordKey = getInteractiveWordKey(word)
            const active = activeWordKey === wordKey
            return (
              <button
                key={wordKey}
                type="button"
                className={cn(
                  "group flex w-full cursor-pointer items-start gap-3 border-b border-border/50 px-4 py-3 text-left transition hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-foreground/[0.05]" : "",
                )}
                onClick={() => onWordClick(word)}
                aria-label={`播放 ${getInteractiveWordAudioLabel(word)} 的发音`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {word.correctedEn}
                    </span>
                    {word.status === 2 ? (
                      <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                        已修正
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block truncate text-xs leading-5 text-muted-foreground">
                    {[word.ipa, word.zh].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Volume2
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0 transition",
                    active
                      ? "text-foreground opacity-100"
                      : "text-muted-foreground opacity-0 group-hover:opacity-70",
                  )}
                  aria-hidden="true"
                />
              </button>
            )
          })}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-5 text-center text-xs leading-5 text-muted-foreground">
          这张图片还没有可定位的单词数据。
        </div>
      )}
    </aside>
  )
}
