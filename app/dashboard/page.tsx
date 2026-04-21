"use client"

import Link from "next/link"
import {
  ArrowRight,
  CheckCircle2,
  ImageIcon,
  Wallet,
  XCircle,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import {
  formatGenerationRange,
  getImageProviderLabel,
} from "@/lib/packages"
import { formatCurrency, formatRelative } from "@/lib/format"

export default function DashboardPage() {
  const { user, balance, generations, recharges } = useAuth()

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayCount = generations.filter(
    (g) => new Date(g.createdAt) >= today,
  ).length
  const totalCount = generations.length
  const totalSpent = recharges
    .filter((r) => r.status === "success")
    .reduce((sum, r) => sum + r.amount, 0)

  const recentGenerations = generations.slice(0, 5)
  const recentRecharges = recharges.slice(0, 5)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          你好，{user?.name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          在这里查看余额、最近活动和账户记录
        </p>
      </div>

      {/* Balance + stats */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-border bg-foreground p-6 text-background md:col-span-1">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-background/70">
            <Wallet className="h-3.5 w-3.5" />
            当前余额
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-serif text-5xl font-semibold tabular-nums">
              {balance}
            </span>
            <span className="text-sm text-background/70">credits</span>
          </div>
          <p className="mt-2 text-xs text-background/60">
            按模型不同约可生成 {formatGenerationRange(balance)} 张插画
          </p>
          <Button
            asChild
            size="sm"
            className="mt-5 w-full bg-background text-foreground hover:bg-background/90"
          >
            <Link href="/dashboard/recharge">
              立即充值
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            累计生成
          </div>
          <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
            {totalCount}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            今日新增 {todayCount} 张
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            累计充值
          </div>
          <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
            {formatCurrency(totalSpent)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            共 {recharges.length} 笔订单
          </p>
        </div>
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
          <EmptyBlock
            icon={<ImageIcon className="h-5 w-5" />}
            title="暂无生成记录"
            action={
              <Button size="sm" variant="outline" asChild>
                <Link href="/">去生成第一张</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {recentGenerations.map((g) => (
              <li
                key={g.id}
                className="flex items-center gap-3 px-4 py-3 text-sm"
              >
                {g.status === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-foreground/70" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{g.topic}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatRelative(g.createdAt)} ·{" "}
                    {getImageProviderLabel(g.provider)} · {g.style}
                  </div>
                </div>
                <div className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  -{g.cost}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent recharges */}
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
                    {formatRelative(r.createdAt)} · +{r.credits} credits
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
