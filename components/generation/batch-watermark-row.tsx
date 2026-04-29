"use client"

import Link from "next/link"
import { Building2, Crown, Settings2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import type { User } from "@/types/user"

function hasActiveVip(user: User) {
  if (user.vipTier !== "vip" && user.vipTier !== "super") return false
  if (!user.vipExpireAt) return false
  return new Date(user.vipExpireAt).getTime() > Date.now()
}

type WatermarkScope = "single" | "batch"

function getWatermarkState(
  user: User | null,
  ready: boolean,
  scope: WatermarkScope,
) {
  const targetLabel = scope === "batch" ? "批量生成图片" : "生成图片"
  const missingLogoTarget = scope === "batch" ? "当前批次" : "本次生成"

  if (!ready) {
    return {
      canUse: false,
      message: "正在读取水印配置...",
      actionHref: null,
      actionLabel: null,
      icon: Settings2,
    }
  }

  if (!user) {
    return {
      canUse: false,
      message: `登录后可为${targetLabel}添加机构水印`,
      actionHref: "/login?next=/",
      actionLabel: "去登录",
      icon: Settings2,
    }
  }

  if (!hasActiveVip(user)) {
    return {
      canUse: false,
      message: "开通 VIP 后可在图片上添加机构水印",
      actionHref: "/dashboard/membership",
      actionLabel: "去开通",
      icon: Crown,
    }
  }

  if (!user.watermark.logoUrl) {
    return {
      canUse: false,
      message: `暂未配置机构 Logo，${missingLogoTarget}不会添加水印`,
      actionHref: "/dashboard/settings?tab=watermark",
      actionLabel: "去设置",
      icon: Settings2,
    }
  }

  return {
    canUse: true,
    message: `已配置：${user.watermark.institutionName || "机构 Logo"} · Logo 已上传`,
    actionHref: "/dashboard/settings?tab=watermark",
    actionLabel: "去设置",
    icon: Building2,
  }
}

export function BatchWatermarkRow({
  user,
  ready,
  checked,
  disabled,
  scope = "batch",
  compact = false,
  onCheckedChange,
}: {
  user: User | null
  ready: boolean
  checked: boolean
  disabled?: boolean
  scope?: WatermarkScope
  compact?: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  const state = getWatermarkState(user, ready, scope)
  const switchDisabled = disabled || !state.canUse
  const Icon = state.icon
  const lockedLabel =
    scope === "batch" ? "本批次已提交" : "本次生成中"
  const switchLabel = scope === "batch" ? "添加到本批次" : "添加到本次"

  return (
    <div
      className={cn(
        "mb-2 flex flex-col gap-3 rounded-xl border border-border bg-background/70 px-3 py-3 text-left sm:flex-row sm:items-center sm:justify-between",
        compact && "bg-card/80 sm:flex-col sm:items-stretch",
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium">机构水印</div>
          <div className="mt-0.5 break-words text-xs leading-5 text-muted-foreground">
            {disabled && state.canUse
              ? `${lockedLabel}，水印状态已锁定：${checked ? "已添加" : "未添加"}`
              : state.message}
          </div>
        </div>
      </div>

      <div
        className={cn(
          "flex shrink-0 flex-wrap items-center gap-2 sm:justify-end",
          compact && "w-full",
        )}
      >
        {state.actionHref && state.actionLabel ? (
          <Button
            variant="outline"
            size="sm"
            className={cn("h-8 rounded-full px-3", compact && "flex-1")}
            asChild
          >
            <Link href={state.actionHref}>{state.actionLabel}</Link>
          </Button>
        ) : null}
        <label
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground",
            switchDisabled ? "cursor-not-allowed opacity-70" : "",
            compact && "min-h-9 flex-1 justify-between",
          )}
        >
          <span>{switchLabel}</span>
          <Switch
            checked={state.canUse ? checked : false}
            disabled={switchDisabled}
            onCheckedChange={onCheckedChange}
            aria-label={`添加机构水印到${scope === "batch" ? "本批次" : "本次生成"}`}
          />
        </label>
      </div>
    </div>
  )
}
