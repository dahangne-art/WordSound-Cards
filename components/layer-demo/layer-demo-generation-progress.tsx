"use client"

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  PauseCircle,
  Sparkles,
} from "lucide-react"

import { LayerDemoJobRow } from "@/components/layer-demo/layer-demo-job-row"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import type {
  LayerDemoBudgetSnapshot,
  LayerDemoBudgetUnit,
  LayerDemoJob,
} from "@/types/layer-demo"

type UnitKind = LayerDemoBudgetUnit["kind"]

type UnitCounter = {
  total: number
  done: number
}

function countUnits(budget: LayerDemoBudgetSnapshot | null, kind: UnitKind): UnitCounter {
  const units = budget?.units.filter((unit) => unit.kind === kind) ?? []
  return {
    total: units.length,
    done: units.filter(
      (unit) =>
        unit.status === "ready" ||
        unit.status === "failed" ||
        unit.status === "skipped",
    ).length,
  }
}

function formatSummaryCount(counter: UnitCounter, options?: { pendingLabel?: string }) {
  if (counter.total <= 0) return options?.pendingLabel ?? "待识别后更新"
  return `${counter.done}/${counter.total}`
}

function getVisibleJobs(jobs: Record<string, LayerDemoJob>) {
  return Object.values(jobs)
    .filter(
      (job) =>
        job.type === "root_image" ||
        job.type === "root_hotspot_enhancement" ||
        job.type === "root_prefetch" ||
        job.type === "detail_image" ||
        job.type === "loop_video" ||
        job.type === "transition_video" ||
        job.status === "queued" ||
        job.status === "running" ||
        job.status === "failed" ||
        job.status === "skipped" ||
        job.status === "paused",
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8)
}

function getActiveJobs(jobs: Record<string, LayerDemoJob>) {
  return Object.values(jobs)
    .filter((job) => job.status === "queued" || job.status === "running")
    .slice(0, 5)
}

function getFailedUnchargedCount(budget: LayerDemoBudgetSnapshot | null) {
  return (
    budget?.units.filter((unit) => unit.status === "failed" && unit.chargedCredits === 0)
      .length ?? 0
  )
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

function computeProgressValue(input: {
  budget: LayerDemoBudgetSnapshot | null
  activeJobs: LayerDemoJob[]
  budgetPaused: boolean
}) {
  if (!input.budget) {
    return input.activeJobs.length ? 12 : 0
  }
  if (input.budgetPaused) {
    const known = input.budget.estimatedKnownCredits
    const charged = input.budget.chargedCredits
    if (known <= 0) return 64
    return clampPercent(Math.max((charged / known) * 100, 28))
  }

  const totalUnits = input.budget.units.length
  const completedUnits = input.budget.units.filter(
    (unit) =>
      unit.status === "ready" ||
      unit.status === "failed" ||
      unit.status === "skipped",
  ).length
  if (totalUnits > 0) {
    return clampPercent((completedUnits / totalUnits) * 100)
  }
  if (input.budget.warnings.includes("hotspots_pending")) {
    return 18
  }
  if (input.activeJobs.length) return 26
  return 100
}

function getStageState(input: {
  budget: LayerDemoBudgetSnapshot | null
  activeJobs: LayerDemoJob[]
  visibleJobs: LayerDemoJob[]
  message?: string
  budgetPaused: boolean
}) {
  const knownHotspots = input.budget?.discovery.knownHotspots ?? 0
  const currentMessage = input.message?.trim() ?? ""
  const hasFailures = input.visibleJobs.some((job) => job.status === "failed")
  const hasActiveJobs = input.activeJobs.length > 0
  const hasReadyUnits =
    (input.budget?.units.some((unit) => unit.status === "ready") ?? false) ||
    input.visibleJobs.some((job) => job.status === "ready")
  const hotspotsPending = input.budget?.warnings.includes("hotspots_pending") ?? false

  if (input.budgetPaused) {
    return {
      tone: "paused" as const,
      badge: "预算暂停",
      title: "已达到当前预算，后续预生成已暂停",
      description: "提高预算后可以继续生成后续页面、页面动效和跳转视频。",
    }
  }

  if (currentMessage) {
    if (currentMessage.includes("可学习")) {
      return {
        tone: "active" as const,
        badge: "已可学习",
        title: "根页已经可学习，后台正在补充增强效果",
        description: currentMessage,
      }
    }
    if (currentMessage.includes("动效")) {
      return {
        tone: "active" as const,
        badge: "生成中",
        title: "正在补全页面动效与跳转视频",
        description: currentMessage,
      }
    }
    if (currentMessage.includes("细节页")) {
      return {
        tone: "active" as const,
        badge: "预生成中",
        title: "正在扩展后续细节页",
        description: currentMessage,
      }
    }
    if (currentMessage.includes("识别") || currentMessage.includes("插画")) {
      return {
        tone: "active" as const,
        badge: "生成中",
        title: "正在生成首页插画并识别可点击物品",
        description: currentMessage,
      }
    }
  }

  if (hotspotsPending || !hasReadyUnits) {
    return {
      tone: "active" as const,
      badge: hasActiveJobs ? "生成中" : "准备中",
      title: "正在生成首页插画并识别可点击物品",
      description: "首页完成后会开始统计后续页面、页面动效和跳转视频。",
    }
  }

  if (hasActiveJobs) {
    return {
      tone: "active" as const,
      badge: "预生成中",
      title: `已识别 ${knownHotspots} 个物品，正在继续补充后续内容`,
      description: "系统会根据你的设置继续补全页面、页面动效和跳转视频。",
    }
  }

  if (hasFailures) {
    return {
      tone: "warning" as const,
      badge: "部分完成",
      title: "本轮生成已结束，部分任务未成功完成",
      description: "可以展开细节查看失败项，失败且未完成的任务不会扣费。",
    }
  }

  return {
    tone: "done" as const,
    badge: "已完成",
    title: "当前已发现任务已处理完成",
    description: "你现在可以继续点击页面中的物品，系统会按需要补充下一层内容。",
  }
}

function getProgressLabel(input: {
  budget: LayerDemoBudgetSnapshot | null
  budgetPaused: boolean
}) {
  if (!input.budget) return "任务创建中"
  const totalUnits = input.budget.units.length
  const completedUnits = input.budget.units.filter(
    (unit) =>
      unit.status === "ready" ||
      unit.status === "failed" ||
      unit.status === "skipped",
  ).length

  if (input.budgetPaused) {
    return `已处理 ${completedUnits}/${Math.max(totalUnits, completedUnits)} 个已发现任务`
  }
  if (input.budget.warnings.includes("hotspots_pending")) {
    return "首页完成后开始统计后续任务"
  }
  if (totalUnits <= 0) return "等待任务进入队列"
  return `已处理 ${completedUnits}/${totalUnits} 个已发现任务`
}

function SummaryChip({
  label,
  value,
  emphasize = false,
  tone = "default",
}: {
  label: string
  value: string | number
  emphasize?: boolean
  tone?: "default" | "success" | "warning"
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] leading-none",
        tone === "warning"
          ? "border-amber-200 bg-amber-50 text-amber-950"
          : tone === "success"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-[#d8ebf4] bg-[#f8fcff] text-[#60717b]",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "tabular-nums text-[#0f172a]",
          emphasize ? "font-semibold" : "font-medium",
          tone === "warning" ? "text-amber-950" : "",
          tone === "success" ? "text-emerald-900" : "",
        )}
      >
        {value}
      </span>
    </div>
  )
}

export function LayerDemoGenerationProgress({
  budget,
  jobs,
  message,
  continueBudgetCredits,
  onContinueBudget,
  onContinueBudgetChange,
}: {
  budget: LayerDemoBudgetSnapshot | null
  jobs: Record<string, LayerDemoJob>
  message?: string
  continueBudgetCredits?: number
  onContinueBudget?: () => void
  onContinueBudgetChange?: (value: number) => void
}) {
  const page = countUnits(budget, "detail_image")
  const root = countUnits(budget, "root_image")
  const loop = countUnits(budget, "page_loop_video")
  const transition = countUnits(budget, "transition_video")
  const activeJobs = getActiveJobs(jobs)
  const visibleJobs = getVisibleJobs(jobs)
  const budgetPaused =
    budget?.warnings.includes("budget_exceeded") ||
    visibleJobs.some((job) => job.status === "paused")
  const failedUnchargedCount = getFailedUnchargedCount(budget)

  if (!budget && !activeJobs.length && !message) return null

  const stage = getStageState({
    budget,
    activeJobs,
    visibleJobs,
    message,
    budgetPaused,
  })
  const progressValue = computeProgressValue({
    budget,
    activeJobs,
    budgetPaused,
  })
  const progressLabel = getProgressLabel({
    budget,
    budgetPaused,
  })

  const pageSummary = formatSummaryCount({
    total: root.total + page.total,
    done: root.done + page.done,
  })
  const loopSummary = formatSummaryCount(loop)
  const transitionSummary = formatSummaryCount(transition)
  const chargedCredits = budget?.chargedCredits ?? 0
  const remainingBudget = budget?.remainingBudgetCredits ?? 0

  return (
    <div className="rounded-[1.5rem] border border-[#d8ebf4] bg-white/86 p-4 text-left shadow-[0_24px_60px_-46px_rgba(14,116,144,0.52)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium leading-none",
                stage.tone === "paused"
                  ? "border-amber-200 bg-amber-50 text-amber-950"
                  : stage.tone === "done"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : stage.tone === "warning"
                      ? "border-orange-200 bg-orange-50 text-orange-950"
                      : "border-[#cce8f4] bg-[#f4fbff] text-[#0369a1]",
              )}
            >
              {stage.tone === "done" ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : stage.tone === "paused" ? (
                <PauseCircle className="h-3 w-3" />
              ) : stage.tone === "warning" ? (
                <AlertTriangle className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {stage.badge}
            </span>
            {activeJobs.length ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#6d7680]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0ea5e9]" />
                后台处理中
              </span>
            ) : null}
          </div>
          <div className="mt-3 text-base font-semibold tracking-[0.01em] text-[#0f172a]">
            {stage.title}
          </div>
          <div className="mt-1 max-w-[42rem] text-sm leading-6 text-[#60717b]">
            {stage.description}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-[1.2rem] border border-[#e3f0f7] bg-[#f8fcff] px-3 py-3">
        <div className="flex items-center justify-between gap-3 text-xs text-[#60717b]">
          <span>{progressLabel}</span>
          <span className="font-semibold tabular-nums text-[#0f172a]">
            {Math.round(progressValue)}%
          </span>
        </div>
        <Progress
          value={progressValue}
          className={cn(
            "mt-2 h-2.5 bg-[#d9ecf7]",
            stage.tone === "paused" ? "[&>div]:bg-amber-500" : "",
            stage.tone === "done" ? "[&>div]:bg-emerald-500" : "",
          )}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <SummaryChip label="页面" value={pageSummary} emphasize />
          <SummaryChip label="动效" value={loopSummary} />
          <SummaryChip label="转场" value={transitionSummary} />
          <SummaryChip label="已扣" value={chargedCredits} tone="success" />
          <SummaryChip label="预算剩余" value={remainingBudget} />
          {failedUnchargedCount > 0 ? (
            <SummaryChip label="失败未扣费" value={failedUnchargedCount} tone="warning" />
          ) : null}
        </div>
      </div>

      {budgetPaused ? (
        <div className="mt-3 rounded-[1.2rem] border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-sm leading-6 text-amber-950">
          <div className="font-medium">后续预生成已暂停</div>
          <div className="mt-1 text-[13px] text-amber-900/90">
            当前已发现任务超过预算上限。提高预算后，系统会继续生成尚未完成的页面、页面动效和跳转视频。
          </div>
          {onContinueBudget ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {onContinueBudgetChange && continueBudgetCredits !== undefined ? (
                <Input
                  type="number"
                  value={continueBudgetCredits}
                  className="h-9 w-36 rounded-full border-amber-200 bg-white text-sm tabular-nums"
                  onChange={(event) => onContinueBudgetChange(Number(event.target.value))}
                />
              ) : null}
              <Button
                type="button"
                variant="secondary"
                className="h-9 rounded-full border border-amber-300 bg-white px-4 text-sm text-amber-950 hover:bg-amber-100"
                onClick={onContinueBudget}
              >
                提高预算继续
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {visibleJobs.length ? (
        <details className="mt-3 rounded-[1.1rem] border border-[#e3f0f7] bg-white/72 px-3 py-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-[#60717b] marker:hidden">
            <ChevronDown className="h-3.5 w-3.5" />
            查看任务细节
            <span className="text-xs font-normal text-[#8a98a5]">
              {visibleJobs.length} 项
            </span>
          </summary>
          <div className="mt-3 space-y-1.5">
            {visibleJobs.map((job) => (
              <LayerDemoJobRow key={job.id} job={job} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  )
}
