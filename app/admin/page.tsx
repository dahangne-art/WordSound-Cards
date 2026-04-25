"use client"

import { useEffect, useState } from "react"

import { apiFetch } from "@/lib/api-client"
import { formatCurrency } from "@/lib/format"

type Stats = {
  totalUsers: number
  todayNewUsers: number
  todayOrders: number
  todayPaidAmount: number
  todayGenerations: number
  failedGenerations: number
  abnormalOrders: number
  todayBatches: number
  activeBatches: number
  todayBatchExports: number
}

export default function AdminHomePage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const data = await apiFetch<{ stats: Stats }>("/api/admin/stats")
        setStats(data.stats)
      } catch (err) {
        setError(err instanceof Error ? err.message : "统计数据加载失败")
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  if (loading) {
    return <div className="text-sm text-muted-foreground">正在加载后台统计…</div>
  }

  if (error || !stats) {
    return <div className="text-sm text-destructive">{error || "统计数据加载失败"}</div>
  }

  const cards = [
    { label: "总用户数", value: `${stats.totalUsers}` },
    { label: "今日新增用户", value: `${stats.todayNewUsers}` },
    { label: "今日订单数", value: `${stats.todayOrders}` },
    { label: "今日支付金额", value: formatCurrency(stats.todayPaidAmount) },
    { label: "今日生成数", value: `${stats.todayGenerations}` },
    { label: "今日批次数", value: `${stats.todayBatches}` },
    { label: "进行中批次", value: `${stats.activeBatches}` },
    { label: "今日 ZIP 导出", value: `${stats.todayBatchExports}` },
    { label: "失败生成数", value: `${stats.failedGenerations}` },
    { label: "异常订单数", value: `${stats.abnormalOrders}` },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          后台概览
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看用户、订单、积分和生成情况的核心数据。
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-border bg-card p-6 shadow-sm"
          >
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              {item.label}
            </div>
            <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
              {item.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
