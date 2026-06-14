"use client"

import Link from "next/link"
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Crown,
  History,
  Home,
  Loader2,
  Settings2,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import { MascotEmptyState } from "@/components/mascot-empty-state"
import { useAuth } from "@/lib/auth-context"
import { formatCurrency, formatDateTime, formatGenerationCharge, formatRelative } from "@/lib/format"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import {
  formatGenerationRange,
  getImageProviderLabel,
} from "@/lib/packages"

type QuickLink = {
  href: string
  label: string
  icon: LucideIcon
  tone?: "dark"
}

export default function DashboardPage() {
  const { user, balance, generations, recharges, localMode } = useAuth()

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayCount = generations.filter(
    (g) => new Date(g.createdAt) >= today,
  ).length
  const recentGenerationCount = generations.length
  const recentSpent = recharges
    .filter((r) => r.status === "success")
    .reduce((sum, r) => sum + r.amount, 0)

  const recentGenerations = generations.slice(0, 5)
  const recentRecharges = recharges.slice(0, 5)
  const quickLinks: QuickLink[] = localMode
    ? [
        { href: "/", label: "开始生成", icon: Home, tone: "dark" },
        { href: "/dashboard/history", label: "生成历史", icon: History },
        { href: "/setup", label: "模型配置", icon: Settings2 },
        { href: "/dashboard/settings?tab=watermark", label: "本地水印", icon: Settings2 },
      ]
    : [
        { href: "/", label: "开始生成", icon: Home, tone: "dark" },
        { href: "/dashboard/history", label: "生成历史", icon: History },
        { href: "/dashboard/recharge", label: "充值 AI 点", icon: Wallet },
        { href: "/dashboard/settings?tab=watermark", label: "机构水印", icon: Settings2 },
      ]

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight md:text-3xl">
          你好，{user?.name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localMode
            ? "本地单用户模式已启用，配置模型后即可自用生成。"
            : "在这里查看余额、最近活动和账户记录"}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:hidden">
        {quickLinks.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className={
                item.tone === "dark"
                  ? "rounded-[1.15rem] bg-[#1c1917] p-4 text-white shadow-[0_18px_44px_-34px_rgba(28,25,23,0.9)]"
                  : "rounded-[1.15rem] border border-border bg-card p-4 shadow-sm"
              }
            >
              <Icon className="h-5 w-5" />
              <div className="mt-3 text-sm font-semibold">{item.label}</div>
            </Link>
          )
        })}
      </div>

      {/* Balance + stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-[1.35rem] border border-border bg-foreground p-5 text-background shadow-[0_18px_48px_-36px_rgba(28,25,23,0.85)] md:col-span-1 md:rounded-2xl md:p-6 md:shadow-none">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-background/70">
            <Wallet className="h-3.5 w-3.5" />
            {localMode ? "本地额度" : "当前余额"}
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-serif text-4xl font-semibold tabular-nums md:text-5xl">
              {localMode ? "∞" : balance}
            </span>
            <span className="text-sm text-background/70">AI 点</span>
          </div>
          <p className="mt-2 text-xs text-background/60">
            {localMode
              ? "本地开源模式不会扣费，也不需要充值。"
              : `当前余额约可生成 ${formatGenerationRange(balance)} 张插画`}
          </p>
          <Button
            asChild
            size="sm"
            className="mt-5 w-full bg-background text-foreground hover:bg-background/90"
          >
            <Link href={localMode ? "/setup" : "/dashboard/recharge"}>
              {localMode ? "查看模型配置" : "立即充值"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        <div className="rounded-[1.35rem] border border-border bg-card p-5 shadow-sm md:rounded-2xl md:p-6">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {localMode ? "运行模式" : "当前会员"}
          </div>
          <div className="mt-3 flex items-center gap-2 font-serif text-2xl font-semibold md:text-3xl">
            <Crown className="h-6 w-6 text-foreground/70" />
            <span>
              {localMode
                ? "本地自用"
                : user?.vipTier === "super"
                ? "超级会员"
                : user?.vipTier === "vip"
                  ? "VIP"
                  : "免费用户"}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {localMode
              ? "系统自动创建本地管理员，不开放注册、登录或多租户。"
              : user?.vipExpireAt
              ? `有效期至 ${formatDateTime(user.vipExpireAt)}`
              : "开通 VIP 可启用机构水印，并赠送生图 AI 点"}
          </p>
          {localMode ? null : (
            <Button className="mt-5" size="sm" variant="outline" asChild>
              <Link href="/dashboard/membership">查看会员方案</Link>
            </Button>
          )}
        </div>

        <div className="rounded-[1.35rem] border border-border bg-card p-5 shadow-sm md:rounded-2xl md:p-6">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            最近生成
          </div>
          <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
            {recentGenerationCount}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            最近记录中今日 {todayCount} 张
          </p>
        </div>

        {localMode ? (
          <div className="rounded-[1.35rem] border border-border bg-card p-5 shadow-sm md:col-span-2 md:rounded-2xl md:p-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              模型配置
            </div>
            <div className="mt-3 font-serif text-3xl font-semibold">
              已启用本地配置
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              URL 和 API Key 保存在本机 data/app-settings.json，可随时回到首次配置页调整。
            </p>
            <Button className="mt-5" size="sm" variant="outline" asChild>
              <Link href="/setup">打开配置</Link>
            </Button>
          </div>
        ) : (
          <div className="rounded-[1.35rem] border border-border bg-card p-5 shadow-sm md:col-span-2 md:rounded-2xl md:p-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              最近充值
            </div>
            <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
              {formatCurrency(recentSpent)}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              最近 {recharges.length} 笔订单
            </p>
          </div>
        )}
      </div>

      {/* Recent generations */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium">最近生成</h2>
          <Link
            href="/dashboard/history"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            查看全部 →
          </Link>
        </div>

        {recentGenerations.length === 0 ? (
          <MascotEmptyState
            title="还没有生成记录"
            description="先让园丁鸟帮你准备第一张图片素材。"
            action={
              <Button size="sm" variant="outline" asChild>
                <Link href="/">去生成第一张</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-[1.15rem] border border-border bg-card md:rounded-xl">
            {recentGenerations.map((g) => (
              <li
                key={g.generationNo ?? g.id}
                className="flex items-center gap-3 px-4 py-3 text-sm"
              >
                <div className="relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary md:h-8 md:w-8 md:rounded-full">
                  {g.status === "success" && g.generationNo ? (
                    <GenerationPreviewImage
                      assetUrl={getGenerationAssetUrl(g.generationNo, "preview", {
                        watermarkVersion: user?.watermark.version,
                        watermarkEnabled: g.watermarkEnabled,
                      })}
                      fallbackSrc={g.imageUrl}
                      alt={g.title ?? g.topic}
                      className="object-cover md:hidden"
                      sizes="4rem"
                    />
                  ) : null}
                  <div className="absolute inset-0 hidden place-items-center md:grid">
                    {g.status === "success" ? (
                      <CheckCircle2 className="h-4 w-4 text-foreground/70" />
                    ) : g.status === "processing" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : g.status === "queued" ? (
                      <Clock3 className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive" />
                    )}
                  </div>
                  {g.status !== "success" ? (
                    <div className="absolute inset-0 grid place-items-center md:hidden">
                      {g.status === "processing" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : g.status === "queued" ? (
                        <Clock3 className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{g.title ?? g.topic}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatRelative(g.createdAt)} ·{" "}
                    {getImageProviderLabel(g.provider)} · {g.style}
                  </div>
                </div>
                <div className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {formatGenerationCharge(g.cost, g.status)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {localMode ? null : (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium">最近充值</h2>
            <Link
              href="/dashboard/recharges"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              查看全部 →
            </Link>
          </div>

          {recentRecharges.length === 0 ? (
            <EmptyBlock
              icon={<Wallet className="h-5 w-5" />}
              title="暂无充值记录"
              action={
                <Button size="sm" variant="outline" asChild>
                  <Link href="/dashboard/recharge">去充值</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {recentRecharges.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 px-4 py-3 text-sm"
                >
                  <Wallet className="h-4 w-4 shrink-0 text-foreground/70" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{r.packageName}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatRelative(r.createdAt)} · +{r.credits} AI 点
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-medium tabular-nums">
                    {formatCurrency(r.amount)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function EmptyBlock({
  icon,
  title,
  action,
}: {
  icon: React.ReactNode
  title: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
      <div className="text-muted-foreground">{icon}</div>
      <p className="text-sm text-muted-foreground">{title}</p>
      {action}
    </div>
  )
}
