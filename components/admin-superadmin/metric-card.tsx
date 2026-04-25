import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type MetricCardProps = {
  label: string
  value: string
  description?: string
  icon: LucideIcon
  tone?: "default" | "accent" | "warn"
}

export function MetricCard({
  label,
  value,
  description,
  icon: Icon,
  tone = "default",
}: MetricCardProps) {
  return (
    <div className="rounded-[8px] border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-muted-foreground">
            {label}
          </div>
          <div className="mt-2 break-words text-2xl font-semibold tracking-normal tabular-nums text-foreground">
            {value}
          </div>
        </div>
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border",
            tone === "accent"
              ? "border-teal-200 bg-teal-50 text-teal-700"
              : tone === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-border bg-secondary text-muted-foreground",
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      {description ? (
        <div className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {description}
        </div>
      ) : null}
    </div>
  )
}
