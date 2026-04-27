"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Receipt } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PaginationControls } from "@/components/pagination-controls"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { apiFetch } from "@/lib/api-client"
import { formatCurrency, formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type RechargeRecord = {
  id: string
  orderNo?: string
  packageId: string | null
  packageName: string
  credits: number
  amount: number
  status: string
  payChannel?: string | null
  paidAt?: string | null
  expiredAt?: string | null
  createdAt: string
}

type RechargeSummary = {
  totalPaidAmount: number
  totalPaidAmountFen: number
  totalPaidCredits: number
}

function isPaidStatus(status: string) {
  return status === "paid" || status === "success"
}

export default function RechargesHistoryPage() {
  const [recharges, setRecharges] = useState<RechargeRecord[]>([])
  const [summary, setSummary] = useState<RechargeSummary | null>(null)
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadOrders(nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{
        orders: RechargeRecord[]
        pagination: PaginationMeta
        summary: RechargeSummary
      }>(`/api/orders?${params.toString()}`)
      if (
        data.orders.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadOrders(previousPage)
        return
      }
      setRecharges(data.orders)
      setPagination(data.pagination)
      setSummary(data.summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : "充值记录加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadOrders()
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          充值记录
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          共 {pagination?.total ?? 0} 笔 · 累计{" "}
          {formatCurrency(summary?.totalPaidAmount ?? 0)} · 到账{" "}
          {summary?.totalPaidCredits ?? 0} credits
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground">正在加载充值记录…</div>
      ) : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      {recharges.length === 0 && !loading ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
          <Receipt className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">还没有任何充值记录</p>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/recharge">去充值</Link>
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>充值内容</TableHead>
                <TableHead className="hidden md:table-cell">订单号</TableHead>
                <TableHead className="hidden md:table-cell">时间</TableHead>
                <TableHead>状态</TableHead>
                <TableHead className="text-right">到账</TableHead>
                <TableHead className="text-right">金额</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recharges.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="font-medium">{item.packageName}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground md:hidden">
                      {formatDateTime(item.createdAt)}
                    </div>
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                    {(item.orderNo ?? item.id).slice(0, 16).toUpperCase()}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {formatDateTime(item.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        isPaidStatus(item.status)
                          ? "secondary"
                          : item.status === "pending"
                            ? "outline"
                            : item.status === "refunded"
                              ? "outline"
                              : item.status === "closed"
                                ? "outline"
                                : "destructive"
                      }
                      className="font-normal"
                    >
                      {isPaidStatus(item.status)
                        ? "已到账"
                        : item.status === "pending"
                          ? "处理中"
                          : item.status === "refunded"
                            ? "已退款"
                            : item.status === "closed"
                              ? "已关闭"
                              : "失败"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    +{item.credits}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCurrency(item.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pagination ? (
            <PaginationControls
              pagination={pagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setPage(nextPage)
                void loadOrders(nextPage)
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  )
}
