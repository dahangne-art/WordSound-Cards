"use client"

import { useState, type ReactNode } from "react"
import {
  ChevronDown,
  Layers3,
  SlidersHorizontal,
  Sparkles,
  Video,
  WalletCards,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import {
  getLayerDemoSettingsSummary,
  LAYER_DEMO_MAX_BUDGET_CAP_CREDITS,
  LAYER_DEMO_MIN_BUDGET_CAP_CREDITS,
} from "@/lib/layer-demo-generation-settings"
import type {
  LayerDemoGenerationSettings,
  LayerDemoPageMotionMode,
  LayerDemoPregenerationDepth,
  LayerDemoTransitionVideoMode,
} from "@/types/layer-demo"

function OptionButton<T extends string | number>({
  value,
  current,
  label,
  disabled,
  onSelect,
}: {
  value: T
  current: T
  label: string
  disabled?: boolean
  onSelect: (value: T) => void
}) {
  const active = value === current
  return (
    <Button
      type="button"
      variant={active ? "default" : "secondary"}
      disabled={disabled}
      aria-pressed={active}
      className={
        active
          ? "h-7 rounded-full bg-[#0ea5e9] px-2.5 text-xs text-white shadow-none hover:bg-[#0284c7]"
          : "h-7 rounded-full bg-transparent px-2.5 text-xs text-[#60717b] shadow-none hover:bg-[#edf9ff]"
      }
      onClick={() => onSelect(value)}
    >
      {label}
    </Button>
  )
}

function SettingsGroup({
  icon,
  label,
  children,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#60717b]">
        {icon}
        <span>{label}</span>
      </div>
      <div className="flex flex-wrap gap-1 rounded-full border border-[#d8ebf4] bg-white/76 p-1">
        {children}
      </div>
    </div>
  )
}

function clampBudget(value: number) {
  if (!Number.isFinite(value)) return LAYER_DEMO_MIN_BUDGET_CAP_CREDITS
  return Math.max(
    LAYER_DEMO_MIN_BUDGET_CAP_CREDITS,
    Math.min(LAYER_DEMO_MAX_BUDGET_CAP_CREDITS, Math.trunc(value)),
  )
}

export function LayerDemoGenerationSettingsPanel({
  value,
  disabled,
  balance,
  signedIn,
  onChange,
}: {
  value: LayerDemoGenerationSettings
  disabled?: boolean
  balance: number
  signedIn: boolean
  onChange: (next: LayerDemoGenerationSettings) => void
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const insufficient = signedIn && balance < value.budgetCapCredits
  const summary = getLayerDemoSettingsSummary(value)

  function patch(patchValue: Partial<LayerDemoGenerationSettings>) {
    onChange({
      ...value,
      ...patchValue,
    })
  }

  const controls = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <SettingsGroup
        icon={<Sparkles className="h-3.5 w-3.5 text-[#0ea5e9]" />}
        label="页面动效"
      >
        <OptionButton<LayerDemoPageMotionMode>
          value="off"
          current={value.pageMotionMode}
          label="关闭"
          disabled={disabled}
          onSelect={(pageMotionMode) => patch({ pageMotionMode })}
        />
        <OptionButton<LayerDemoPageMotionMode>
          value="root_only"
          current={value.pageMotionMode}
          label="仅首页"
          disabled={disabled}
          onSelect={(pageMotionMode) => patch({ pageMotionMode })}
        />
        <OptionButton<LayerDemoPageMotionMode>
          value="all_generated"
          current={value.pageMotionMode}
          label="每页"
          disabled={disabled}
          onSelect={(pageMotionMode) => patch({ pageMotionMode })}
        />
      </SettingsGroup>

      <SettingsGroup
        icon={<Video className="h-3.5 w-3.5 text-[#0ea5e9]" />}
        label="跳转视频"
      >
        <OptionButton<LayerDemoTransitionVideoMode>
          value="off"
          current={value.transitionVideoMode}
          label="关闭"
          disabled={disabled}
          onSelect={(transitionVideoMode) => patch({ transitionVideoMode })}
        />
        <OptionButton<LayerDemoTransitionVideoMode>
          value="on_click"
          current={value.transitionVideoMode}
          label="点击时"
          disabled={disabled}
          onSelect={(transitionVideoMode) => patch({ transitionVideoMode })}
        />
        <OptionButton<LayerDemoTransitionVideoMode>
          value="prefetch"
          current={value.transitionVideoMode}
          label="提前"
          disabled={disabled}
          onSelect={(transitionVideoMode) => patch({ transitionVideoMode })}
        />
      </SettingsGroup>

      <SettingsGroup
        icon={<Layers3 className="h-3.5 w-3.5 text-[#0ea5e9]" />}
        label="提前生成"
      >
        <OptionButton<LayerDemoPregenerationDepth>
          value={1}
          current={value.pregenerationDepth}
          label="当前页"
          disabled={disabled}
          onSelect={(pregenerationDepth) => patch({ pregenerationDepth })}
        />
        <OptionButton<LayerDemoPregenerationDepth>
          value={2}
          current={value.pregenerationDepth}
          label="2 层"
          disabled={disabled}
          onSelect={(pregenerationDepth) => patch({ pregenerationDepth })}
        />
        <OptionButton<LayerDemoPregenerationDepth>
          value={3}
          current={value.pregenerationDepth}
          label="3 层"
          disabled={disabled}
          onSelect={(pregenerationDepth) => patch({ pregenerationDepth })}
        />
      </SettingsGroup>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#60717b]">
          <WalletCards className="h-3.5 w-3.5 text-[#0ea5e9]" />
          预算上限
        </label>
        <div className="flex items-center gap-1 rounded-full border border-[#d8ebf4] bg-white/76 p-1 pl-2">
          <Input
            type="number"
            min={LAYER_DEMO_MIN_BUDGET_CAP_CREDITS}
            max={LAYER_DEMO_MAX_BUDGET_CAP_CREDITS}
            value={value.budgetCapCredits}
            disabled={disabled}
            className="h-7 w-24 rounded-full border-0 bg-transparent px-2 text-xs tabular-nums shadow-none focus-visible:ring-0"
            onChange={(event) =>
              patch({
                budgetCapCredits: clampBudget(Number(event.target.value)),
              })
            }
          />
          <span className="shrink-0 pr-2 text-[11px] text-[#60717b]">
            credits
          </span>
        </div>
      </div>
    </div>
  )

  return (
    <Collapsible
      open={mobileOpen}
      onOpenChange={setMobileOpen}
      className="rounded-[1.15rem] border border-[#d8ebf4] bg-[#f8fcff]/72 px-3 py-3 text-left"
    >
      <div className="md:hidden">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea5e9] text-white">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#0f172a]">
                  生成设置
                </span>
                <span className="mt-0.5 block truncate text-xs text-[#6d7680]">
                  {summary}
                </span>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#d8ebf4] bg-white/74 px-2.5 py-1 text-xs font-medium text-[#60717b]">
              {mobileOpen ? "收起" : "调整"}
              <ChevronDown
                className={
                  mobileOpen
                    ? "h-3.5 w-3.5 rotate-180 transition"
                    : "h-3.5 w-3.5 transition"
                }
              />
            </span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-3 border-t border-[#d8ebf4] pt-3">
            {controls}
            {insufficient ? (
              <div className="mt-2 text-[11px] font-medium leading-5 text-destructive">
                余额低于预算上限
              </div>
            ) : null}
            {value.pregenerationDepth === 3 ? (
              <div className="mt-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-950">
                预生成 3 层会随第 2 层识别结果继续扩展，预算会动态更新。
              </div>
            ) : null}
          </div>
        </CollapsibleContent>
      </div>

      <div className="hidden md:block">
        <div className="mb-2 flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea5e9] text-white">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#0f172a]">
                生成设置
              </div>
              <div className="mt-0.5 truncate text-xs text-[#6d7680]">
                {summary}
              </div>
            </div>
          </div>
          {insufficient ? (
            <div className="shrink-0 text-xs font-medium text-destructive">
              余额低于预算上限
            </div>
          ) : null}
        </div>
        {controls}
        {value.pregenerationDepth === 3 ? (
          <div className="mt-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-950">
            预生成 3 层会随第 2 层识别结果继续扩展，页面和视频数量会动态增加。
          </div>
        ) : null}
      </div>
    </Collapsible>
  )
}
