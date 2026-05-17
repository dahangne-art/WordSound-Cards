"use client"

import Link from "next/link"
import { AlertTriangle, CheckCircle2, WalletCards } from "lucide-react"

import {
  getLayerDemoBudgetRuleText,
  getLayerDemoBudgetWarningText,
} from "@/lib/layer-demo-generation-settings"
import type {
  LayerDemoBudgetSnapshot,
  LayerDemoGenerationSettings,
} from "@/types/layer-demo"

export function LayerDemoBudgetCard({
  budget,
  settings,
  balance,
  signedIn,
  preview = false,
}: {
  budget: LayerDemoBudgetSnapshot | null
  settings: LayerDemoGenerationSettings
  balance: number
  signedIn: boolean
  preview?: boolean
}) {
  const knownCredits = budget?.estimatedKnownCredits ?? 0
  const chargedCredits = budget?.chargedCredits ?? 0
  const pendingCredits = budget?.pendingChargeCredits ?? 0
  const remainingBudgetCredits =
    budget?.remainingBudgetCredits ?? settings.budgetCapCredits
  const knownHotspots = budget?.discovery.knownHotspots ?? 0
  const pendingDiscoveryPages = budget?.discovery.pendingDiscoveryPages ?? 0
  const rootPending = budget?.warnings.includes("hotspots_pending") ?? true
  const budgetExceeded = budget?.warnings.includes("budget_exceeded") ?? false
  const loopVideoDisabled =
    budget?.warnings.includes("loop_video_disabled") ?? false
  const thirdLayerEstimate =
    budget?.warnings.includes("third_layer_dynamic_estimate") ??
    settings.pregenerationDepth === 3
  const insufficient = signedIn && balance < settings.budgetCapCredits
  const hasServerBudget = Boolean(budget) && !preview
  const shouldOpenDetails =
    hasServerBudget && (budgetExceeded || loopVideoDisabled || insufficient)
  const showDetails = hasServerBudget || budgetExceeded || loopVideoDisabled || insufficient

  return (
    <div className="px-1 text-left">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-[#6d7680]">
        <WalletCards className="h-4 w-4 shrink-0 text-[#0ea5e9]" />
        <span className="font-semibold text-[#0f172a]">预算</span>
        <span>上限</span>
        <span className="font-semibold tabular-nums text-[#0f172a]">
          {settings.budgetCapCredits}
        </span>
        <span>·</span>
        <span>已知</span>
        <span className="font-semibold tabular-nums text-[#0f172a]">
          {knownCredits}
        </span>
        <span>·</span>
        <span>已扣</span>
        <span className="font-semibold tabular-nums text-[#0f172a]">
          {chargedCredits}
        </span>
        <span>·</span>
        <span>余额</span>
        <span className="font-semibold tabular-nums text-[#0f172a]">
          {signedIn ? balance : "--"}
        </span>
        <span>·</span>
        <span className="text-[#198754]">成功后扣费</span>
        {insufficient ? (
          <>
            <span>·</span>
            <span className="font-medium text-destructive">余额低于预算上限</span>
            <Link
              href="/dashboard/recharge"
              className="font-medium text-destructive underline underline-offset-2"
            >
              去充值
            </Link>
          </>
        ) : null}
      </div>

      {budgetExceeded ? (
        <div className="mt-2 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {getLayerDemoBudgetWarningText("budget_exceeded")}，系统会暂停后续预生成。
        </div>
      ) : null}

      {loopVideoDisabled ? (
        <div className="mt-2 flex items-start gap-2 rounded-2xl border border-[#d8ebf4] bg-[#f8fcff] px-3 py-2 text-xs leading-5 text-[#60717b]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0ea5e9]" />
          {getLayerDemoBudgetWarningText("loop_video_disabled")}，本次不会创建页面动效视频。
        </div>
      ) : null}

      {showDetails ? (
        <details open={shouldOpenDetails} className="mt-2">
          <summary className="cursor-pointer list-none text-[11px] font-medium text-[#60717b] marker:hidden">
            扣费明细
            <span className="ml-2 font-normal text-[#7b8b96]">
              预算不是最终扣费
            </span>
          </summary>
          <div className="mt-2 rounded-[1.15rem] border border-[#d8ebf4] bg-white/72 p-3">
            <div className="grid gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-2xl bg-[#f8fcff] px-3 py-2">
                <div className="text-[11px] text-[#7b8b96]">可能待扣</div>
                <div className="mt-1 font-semibold tabular-nums text-[#0f172a]">
                  {pendingCredits}
                </div>
              </div>
              <div className="rounded-2xl bg-[#f8fcff] px-3 py-2">
                <div className="text-[11px] text-[#7b8b96]">预算剩余</div>
                <div className="mt-1 font-semibold tabular-nums text-[#0f172a]">
                  {remainingBudgetCredits}
                </div>
              </div>
              <div className="rounded-2xl bg-[#f8fcff] px-3 py-2">
                <div className="text-[11px] text-[#7b8b96]">物品识别</div>
                <div className="mt-1 font-semibold tabular-nums text-[#0f172a]">
                  {rootPending
                    ? "待更新"
                    : `${knownHotspots} 个 / 待 ${pendingDiscoveryPages}`}
                </div>
              </div>
            </div>

            <div className="mt-2 space-y-1 text-xs leading-5 text-[#60717b]">
              <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#198754]" />
                {rootPending
                  ? "首页生成后会识别可点击物品，并更新第 2 层预算。"
                  : `已识别 ${knownHotspots} 个可点击物品，待探索页面 ${pendingDiscoveryPages} 个。`}
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#198754]" />
                {getLayerDemoBudgetRuleText()}
              </div>
              {thirdLayerEstimate ? (
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#198754]" />
                  第 3 层会随着第 2 层页面识别结果继续更新。
                </div>
              ) : null}
            </div>
          </div>
        </details>
      ) : null}
    </div>
  )
}
