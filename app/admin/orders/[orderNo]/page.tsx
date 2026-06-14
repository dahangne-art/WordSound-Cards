"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"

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

type OrderDetail = {
  order: {
    orderNo: string
    packageName: string
    orderType?: string
    amount: number
    status: string
    credits: number
    payChannel?: string | null
    createdAt: string
    paidAt?: string | null
    expiredAt?: string | null
    closeReason?: string | null
  }
  paymentTransactions: Array<{
    id: number
    paymentNo: string
    channel: string
    outTradeNo: string
    channelTransactionNo?: string | null
    channelStatus: string
    tradeType?: string | null
    createdAt: string
    paidAt?: string | null
    expiredAt?: string | null
  }>
  paymentCallbacks: Array<{
    id: number
    callbackType: string
    callbackId?: string | null
    verifyStatus: string
    processStatus: string
    outTradeNo?: string | null
    errorMessage?: string | null
    createdAt: string
  }>
  membershipGrants: Array<{
    id: number
    grantNo: string
    tierBefore: string
    tierAfter: string
    expireAtBefore?: string | null
    expireAtAfter?: string | null
    createdAt: string
  }>
}

function formatOrderType(type?: string) {
  if (type === "vip_upgrade") return "VIP 开通/续费"
  if (type === "credit_recharge") return "AI 点充值"
  return type || "-"
}

export default function AdminOrderDetailPage() {
  const params = useParams<{ orderNo: string }>()
  const [data, setData] = useState<OrderDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!params.orderNo) return

    void (async () => {
      try {
        const detail = await apiFetch<OrderDetail>(`/api/admin/orders/${params.orderNo}`)
        setData(detail)
      } catch (err) {
        setError(err instanceof Error ? err.message : "订单详情加载失败")
      }
    })()
  }, [params.orderNo])

  if (error) {
    return <div className="text-sm text-destructive">{error}</div>
  }

  if (!data) {
    return <div className="text-sm text-muted-foreground">正在加载订单详情…</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            订单详情
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            查看支付尝试和回调处理情况。
          </p>
        </div>
        <Link href="/admin/orders" className="text-sm text-muted-foreground hover:text-foreground">
          返回订单列表
        </Link>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 text-sm">
        <div>订单号：{data.order.orderNo}</div>
        <div className="mt-2">内容：{data.order.packageName}</div>
        <div className="mt-2">订单类型：{formatOrderType(data.order.orderType)}</div>
        <div className="mt-2">金额：{formatCurrency(data.order.amount)}</div>
        <div className="mt-2">到账 AI 点：{data.order.credits}</div>
        <div className="mt-2">状态：{data.order.status}</div>
        <div className="mt-2">支付渠道：{data.order.payChannel || "-"}</div>
        <div className="mt-2">创建时间：{formatDateTime(data.order.createdAt)}</div>
        <div className="mt-2">支付时间：{data.order.paidAt ? formatDateTime(data.order.paidAt) : "-"}</div>
        <div className="mt-2">过期时间：{data.order.expiredAt ? formatDateTime(data.order.expiredAt) : "-"}</div>
        <div className="mt-2">关闭原因：{data.order.closeReason || "-"}</div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">支付尝试</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>支付号</TableHead>
                <TableHead>商户单号</TableHead>
                <TableHead>渠道</TableHead>
                <TableHead>微信流水</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>过期时间</TableHead>
                <TableHead>创建时间</TableHead>
                <TableHead>支付时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.paymentTransactions.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.paymentNo}</TableCell>
                  <TableCell className="font-mono text-xs">{item.outTradeNo}</TableCell>
                  <TableCell className="font-mono text-xs">{item.channel}</TableCell>
                  <TableCell className="font-mono text-xs">{item.channelTransactionNo || "-"}</TableCell>
                  <TableCell>{item.channelStatus}</TableCell>
                  <TableCell>{item.expiredAt ? formatDateTime(item.expiredAt) : "-"}</TableCell>
                  <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                  <TableCell>{item.paidAt ? formatDateTime(item.paidAt) : "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">回调记录</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>回调ID</TableHead>
                <TableHead>回调类型</TableHead>
                <TableHead>渠道回调号</TableHead>
                <TableHead>验签</TableHead>
                <TableHead>处理状态</TableHead>
                <TableHead>商户单号</TableHead>
                <TableHead>错误</TableHead>
                <TableHead>时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.paymentCallbacks.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.id}</TableCell>
                  <TableCell>{item.callbackType}</TableCell>
                  <TableCell className="font-mono text-xs">{item.callbackId || "-"}</TableCell>
                  <TableCell>{item.verifyStatus}</TableCell>
                  <TableCell>{item.processStatus}</TableCell>
                  <TableCell className="font-mono text-xs">{item.outTradeNo || "-"}</TableCell>
                  <TableCell>{item.errorMessage || "-"}</TableCell>
                  <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      {data.membershipGrants.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">会员发放记录</h2>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>发放号</TableHead>
                  <TableHead>变更前</TableHead>
                  <TableHead>变更后</TableHead>
                  <TableHead>原到期</TableHead>
                  <TableHead>新到期</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.membershipGrants.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.grantNo}</TableCell>
                    <TableCell>{item.tierBefore}</TableCell>
                    <TableCell>{item.tierAfter}</TableCell>
                    <TableCell>
                      {item.expireAtBefore ? formatDateTime(item.expireAtBefore) : "-"}
                    </TableCell>
                    <TableCell>
                      {item.expireAtAfter ? formatDateTime(item.expireAtAfter) : "-"}
                    </TableCell>
                    <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  )
}
