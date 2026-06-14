"use client"

import Link from "next/link"
import { ImageIcon, Layers3, PanelsTopLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type ImageStudioMode = "image" | "word-card" | "batch"

const modes = [
  {
    id: "image",
    label: "通用图片",
    icon: ImageIcon,
  },
  {
    id: "word-card",
    label: "单词卡",
    icon: PanelsTopLeft,
    href: "/word-card",
  },
  {
    id: "batch",
    label: "批量",
    icon: Layers3,
  },
] as const

export function GenerationModeSwitch({
  value,
  onChange,
}: {
  value: ImageStudioMode
  onChange: (mode: ImageStudioMode) => void
}) {
  return (
    <div className="grid grid-cols-3 rounded-2xl border border-[#cfeaf7] bg-white/76 p-1 shadow-[0_20px_58px_-42px_rgba(14,116,144,0.9)] backdrop-blur sm:inline-grid">
      {modes.map((mode) => {
        const Icon = mode.icon
        const active = value === mode.id
        const className = cn(
          "h-9 rounded-xl px-3 text-xs font-semibold",
          active
            ? "bg-[#0ea5e9] text-white shadow-[0_12px_26px_-18px_rgba(14,165,233,0.95)] hover:bg-[#0284c7]"
            : "text-[#60717b] hover:bg-white/80 hover:text-[#102a36]",
        )

        if ("href" in mode) {
          return (
            <Button key={mode.id} variant="ghost" size="sm" className={className} asChild>
              <Link href={mode.href}>
                <Icon className="h-4 w-4" />
                {mode.label}
              </Link>
            </Button>
          )
        }

        return (
          <Button
            key={mode.id}
            type="button"
            variant="ghost"
            size="sm"
            className={className}
            onClick={() => onChange(mode.id)}
          >
            <Icon className="h-4 w-4" />
            {mode.label}
          </Button>
        )
      })}
    </div>
  )
}
