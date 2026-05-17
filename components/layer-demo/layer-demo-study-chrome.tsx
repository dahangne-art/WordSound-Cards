"use client"

import type { CSSProperties } from "react"
import { ArrowLeft, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"

type LayerDemoStudyChromeProps = {
  title: string
  parentTitle?: string
  canGoBack?: boolean
  busy?: boolean
  variant?: "default" | "rotated"
  className?: string
  style?: CSSProperties
  onBack?: () => void
}

export function LayerDemoStudyChrome({
  title,
  parentTitle,
  canGoBack,
  busy,
  variant = "default",
  className,
  style,
  onBack,
}: LayerDemoStudyChromeProps) {
  const compact = variant === "rotated"

  return (
    <header
      className={cn(
        "flex items-center gap-2 rounded-full border backdrop-blur",
        compact
          ? "h-10 border-white/45 bg-white/56 px-2 shadow-none backdrop-blur-md"
          : "h-11 border-white/82 bg-white/88 px-2 shadow-[0_14px_34px_-28px_rgba(15,23,42,0.5)] md:h-10",
        className,
      )}
      style={style}
    >
      {canGoBack && onBack ? (
        <button
          type="button"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full text-[#0f172a] transition hover:bg-[#d9f1fb]",
            compact ? "h-8 w-8 bg-white/56" : "h-8 w-8 bg-[#eef8fc]",
          )}
          aria-label="返回上一层"
          title="返回上一层"
          onClick={onBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
      ) : null}

      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white/46 px-3 py-1",
          compact ? "h-7" : "h-8",
        )}
        title={parentTitle ? `${parentTitle} / ${title}` : title}
      >
        {parentTitle ? (
          <>
            <span className="hidden max-w-[6rem] shrink truncate text-xs font-medium text-[#60717b] sm:block">
              {parentTitle}
            </span>
            <span className="hidden text-xs text-[#8da0aa] sm:block">/</span>
          </>
        ) : null}
        <span className="min-w-0 truncate text-sm font-semibold text-[#0f172a]">
          {title}
        </span>
      </div>

      {busy ? (
        <span
          className={cn(
            "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#1681ad]",
            compact ? "h-8 bg-white/56 px-2" : "bg-[#eef8fc]",
          )}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span className="sr-only">生成中</span>
        </span>
      ) : null}
    </header>
  )
}
