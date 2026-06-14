"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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

type AdminOrder = {
  id: string
  orderNo: string
  email?: string
  packageName: string
  orderType?: string
  status: string
  amount: number
  credits: number
  payChannel?: string | null
  createdAt: string
  paidAt?: string | null
}

function formatOrderType(type?: string) {
  if (type === "vip_upgrade") return "VIP 开通/续费"
  if (type === "credit_recharge") return "AI 点充值"
  return type || "-"
}

export default function AdminOrdersPage() {
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState("")
  const [payChannel, setPayChannel] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadOrders(nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set("page", String(nextPage))
      params.set("pageSize", String(PAGE_SIZE))
      if (email.trim()) params.set("email", email.trim())
      if (status.trim()) params.set("status", status.trim())
      if (payChannel.trim()) params.set("payChannel", payChannel.trim())
      if (dateFrom) params.set("dateFrom", dateFrom)
      if (dateTo) params.set("dateTo", dateTo)

      const data = await apiFetch<{
        orders: AdminOrder[]
        pagination: PaginationMeta
      }>(
        `/api/admin/orders${params.toString() ? `?${params.toString()}` : ""}`,
      )
      if (data.orders.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadOrders(previousPage)
        return
      }
      setOrders(data.orders)
      setPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "订单列表加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadOrders()
  }, [])

  async function markPaid(orderNo: string) {
    await apiFetch(`/api/admin/orders/${orderNo}/mark-paid`, {
      method: "POST",
    })
    await loadOrders(page)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          订单管理
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看 AI 点充值与 VIP 订单状态，并支持人工补单。
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-5">
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="用户邮箱"
        />
        <Input
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="状态，如 paid"
        />
        <Input
          value={payChannel}
          onChange={(e) => setPayChannel(e.target.value)}
          placeholder="渠道，如 wechat_native"
        />
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
        />
      </div>
      <div>
        <Button
          onClick={() => {
            setPage(1)
            void loadOrders(1)
          }}
        >
          筛选
        </Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载订单列表…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>订单号</TableHead>
              <TableHead>用户</TableHead>
              <TableHead>内容</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>渠道</TableHead>
              <TableHead>到账 AI 点</TableHead>
              <TableHead>金额</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead>支付时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id}>
                <TableCell className="font-mono text-xs">{order.orderNo}</TableCell>
                <TableCell>{order.email || "-"}</TableCell>
                <TableCell>{order.packageName}</TableCell>
                <TableCell>{formatOrderType(order.orderType)}</TableCell>
                <TableCell>{order.status}</TableCell>
                <TableCell className="font-mono text-xs">
                  {order.payChannel || "-"}
                </TableCell>
                <TableCell className="tabular-nums">+{order.credits}</TableCell>
                <TableCell>{formatCurrency(order.amount)}</TableCell>
                <TableCell>{formatDateTime(order.createdAt)}</TableCell>
                <TableCell>{order.paidAt ? formatDateTime(order.paidAt) : "-"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/admin/orders/${order.orderNo}`}>详情</Link>
                    </Button>
                    {order.status !== "paid" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void markPaid(order.orderNo)}
                      >
                        人工补单
                      </Button>
                    ) : null}
                  </div>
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
    </div>
  )
}
