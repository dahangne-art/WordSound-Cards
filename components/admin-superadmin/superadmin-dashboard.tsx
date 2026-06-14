"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  Activity,
  Banknote,
  Clock3,
  Gift,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  WalletCards,
} from "lucide-react"

import { MetricCard } from "@/components/admin-superadmin/metric-card"
import { RecentRecords } from "@/components/admin-superadmin/recent-records"
import { SuperadminLogin } from "@/components/admin-superadmin/superadmin-login"
import { UserUsageTable } from "@/components/admin-superadmin/user-usage-table"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { apiFetch, ApiError } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type {
  SuperadminOverview,
  SuperadminUserSort,
} from "@/types/superadmin"

function formatFen(amountFen: number) {
  return `¥${(amountFen / 100).toFixed(2)}`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN").format(value)
}

function OverviewSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <Skeleton className="h-16 w-full" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-32 w-full" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  )
}

function SortButton({
  active,
  children,
  onClick,
}: {
  active: boolean
  children: React.ReactNode
  onClick: () => void
}) {
  return (
    <Button
      size="sm"
      type="button"
      variant={active ? "default" : "outline"}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

export function SuperadminDashboard() {
  const [checkingSession, setCheckingSession] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [overview, setOverview] = useState<SuperadminOverview | null>(null)
  const [loadingOverview, setLoadingOverview] = useState(false)
  const [overviewError, setOverviewError] = useState<string | null>(null)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [email, setEmail] = useState("")
  const [sort, setSort] = useState<SuperadminUserSort>("recent")
  const filtersRef = useRef<{ email: string; sort: SuperadminUserSort }>({
    email: "",
    sort: "recent",
  })
  const initializedRef = useRef(false)

  useEffect(() => {
    filtersRef.current = { email, sort }
  }, [email, sort])

  const loadOverview = useCallback(
    async (next?: { email?: string; sort?: SuperadminUserSort }) => {
      setLoadingOverview(true)
      setOverviewError(null)
      try {
        const currentFilters = {
          ...filtersRef.current,
          ...next,
        }
        const params = new URLSearchParams({
          pageSize: "50",
          sort: currentFilters.sort,
        })
        if (currentFilters.email.trim()) {
          params.set("email", currentFilters.email.trim())
        }

        const data = await apiFetch<SuperadminOverview>(
          `/api/admin-superadmin/overview?${params.toString()}`,
        )
        setOverview(data)
        setAuthenticated(true)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setAuthenticated(false)
          setOverview(null)
          return
        }
        setOverviewError(
          error instanceof Error ? error.message : "总后台数据加载失败",
        )
      } finally {
        setLoadingOverview(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    void (async () => {
      try {
        const session = await apiFetch<{ authenticated: boolean }>(
          "/api/admin-superadmin/session",
        )
        setAuthenticated(session.authenticated)
        if (session.authenticated) {
          await loadOverview({ email: "", sort: "recent" })
        }
      } catch {
        setAuthenticated(false)
      } finally {
        setCheckingSession(false)
      }
    })()
  }, [loadOverview])

  async function handleLogin(password: string) {
    setLoginError(null)
    try {
      await apiFetch("/api/admin-superadmin/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      })
      setAuthenticated(true)
      await loadOverview()
      return true
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "口令错误")
      return false
    }
  }

  async function handleLogout() {
    await apiFetch("/api/admin-superadmin/logout", {
      method: "POST",
    }).catch(() => null)
    setAuthenticated(false)
    setOverview(null)
    setOverviewError(null)
    setLoginError(null)
  }

  function handleSortChange(nextSort: SuperadminUserSort) {
    setSort(nextSort)
    void loadOverview({ sort: nextSort })
  }

  if (checkingSession) {
    return (
      <main className="min-h-screen bg-background">
        <OverviewSkeleton />
      </main>
    )
  }

  if (!authenticated) {
    return <SuperadminLogin error={loginError} onSubmit={handleLogin} />
  }

  const metrics = overview?.metrics
  const metricCards = metrics
    ? [
        {
          label: "总客户数",
          value: formatNumber(metrics.totalCustomers),
          description: `总用户 ${formatNumber(metrics.totalUsers)}，管理员 ${formatNumber(metrics.totalAdmins)}`,
          icon: Users,
          tone: "accent" as const,
        },
        {
          label: "总收入",
          value: formatFen(metrics.totalRevenueFen),
          description: `已支付订单 ${formatNumber(metrics.paidOrders)} / 总订单 ${formatNumber(metrics.totalOrders)}`,
          icon: Banknote,
          tone: "accent" as const,
        },
        {
          label: "今日收入",
          value: formatFen(metrics.todayRevenueFen),
          description: `今日新增用户 ${formatNumber(metrics.todayNewUsers)}`,
          icon: Activity,
        },
        {
          label: "总生成图片",
          value: formatNumber(metrics.totalGenerations),
          description: `成功 ${formatNumber(metrics.successGenerations)}，失败 ${formatNumber(metrics.failedGenerations)}`,
          icon: ImageIcon,
        },
        {
          label: "零成本生成",
          value: formatNumber(metrics.zeroCostGenerations),
          description: "按 generation_records.cost_credits = 0 统计",
          icon: Sparkles,
          tone: "warn" as const,
        },
        {
          label: "赠送额度折算",
          value: formatNumber(metrics.giftGenerationCapacity),
          description: `已发放 ${formatNumber(metrics.giftCreditsIssued)} AI 点`,
          icon: Gift,
          tone: "warn" as const,
        },
        {
          label: "每日赠送",
          value: formatNumber(metrics.dailyLoginGiftIssuedCredits),
          description: `已过期 ${formatNumber(metrics.dailyLoginGiftExpiredCredits)} AI 点`,
          icon: Gift,
          tone: "warn" as const,
        },
        {
          label: "今日活跃用户",
          value: formatNumber(metrics.todayActiveUsers),
          description: `今日生成用户 ${formatNumber(metrics.todayGenerationUsers)}`,
          icon: Clock3,
        },
        {
          label: "当前会员",
          value: formatNumber(metrics.activeVipUsers),
          description: `过期会员 ${formatNumber(metrics.expiredVipUsers)}，免费用户 ${formatNumber(metrics.freeUsers)}`,
          icon: ShieldCheck,
          tone: "accent" as const,
        },
        {
          label: "近 10 分钟活跃",
          value: formatNumber(metrics.recentlyActiveUsers),
          description: "按最近会话 last_seen_at 统计",
          icon: Activity,
        },
        {
          label: "当前积分池",
          value: formatNumber(metrics.totalAvailableCredits),
          description: `累计充值 ${formatNumber(metrics.totalRechargedCredits)}，累计消耗 ${formatNumber(metrics.totalConsumedCredits)}`,
          icon: WalletCards,
        },
      ]
    : []

  return (
    <main className="min-h-screen bg-background">
      <div className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              Superadmin
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-normal">
              总后台
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {overview
                ? `数据生成于 ${formatDateTime(overview.generatedAt)}`
                : "正在加载总后台数据"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href="/admin-superadmin/generation-feedbacks">质量反馈</a>
            </Button>
            <Button
              disabled={loadingOverview}
              variant="outline"
              onClick={() => void loadOverview()}
            >
              {loadingOverview ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              刷新
            </Button>
            <Button variant="outline" onClick={() => void handleLogout()}>
              <LogOut className="h-4 w-4" />
              退出
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8">
        {overviewError ? (
          <Alert variant="destructive">
            <AlertDescription>{overviewError}</AlertDescription>
          </Alert>
        ) : null}

        {!overview && loadingOverview ? <OverviewSkeleton /> : null}

        {overview ? (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {metricCards.map((card) => (
                <MetricCard key={card.label} {...card} />
              ))}
            </section>

            {metrics ? (
              <section className="grid gap-3 md:grid-cols-3">
                <div className="rounded-[8px] border border-border bg-card p-4">
                  <h2 className="text-sm font-semibold">订单状态</h2>
                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">总订单</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.totalOrders)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">已支付</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.paidOrders)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">异常</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.abnormalOrders)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-[8px] border border-border bg-card p-4">
                  <h2 className="text-sm font-semibold">生成状态</h2>
                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">今日生成</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.todayGenerations)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">处理中</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.processingGenerations)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">失败</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.failedGenerations)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-[8px] border border-border bg-card p-4">
                  <h2 className="text-sm font-semibold">用户状态</h2>
                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">启用用户</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.activeUsers)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">禁用用户</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.disabledUsers)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">当前会员</span>
                      <span className="tabular-nums">
                        {formatNumber(metrics.activeVipUsers)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            <section className="space-y-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="text-lg font-semibold tracking-normal">
                    用户使用情况
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    最近活跃用户 Top 50，可按邮箱过滤或切换排序口径。
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex gap-2">
                    <Input
                      className="w-full sm:w-64"
                      placeholder="按邮箱搜索"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                    <Button
                      disabled={loadingOverview}
                      variant="outline"
                      onClick={() => void loadOverview({ email })}
                    >
                      <Search className="h-4 w-4" />
                      搜索
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <SortButton
                      active={sort === "recent"}
                      onClick={() => handleSortChange("recent")}
                    >
                      最近活跃
                    </SortButton>
                    <SortButton
                      active={sort === "revenue"}
                      onClick={() => handleSortChange("revenue")}
                    >
                      收入
                    </SortButton>
                    <SortButton
                      active={sort === "generations"}
                      onClick={() => handleSortChange("generations")}
                    >
                      生成
                    </SortButton>
                  </div>
                </div>
              </div>

              <div
                className={cn(
                  "transition-opacity",
                  loadingOverview ? "opacity-60" : "opacity-100",
                )}
              >
                <UserUsageTable users={overview.users} />
              </div>
            </section>

            <RecentRecords
              generations={overview.recentGenerations}
              orders={overview.recentOrders}
            />
          </>
        ) : null}
      </div>
    </main>
  )
}
