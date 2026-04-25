"use client"

import Link from "next/link"
import { Receipt } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/lib/auth-context"
import { formatCurrency, formatDateTime } from "@/lib/format"

export default function RechargesHistoryPage() {
  const { recharges } = useAuth()

  const totalAmount = recharges
    .filter((item) => item.status === "success")
    .reduce((sum, item) => sum + item.amount, 0)
  const totalCredits = recharges
    .filter((item) => item.status === "success")
    .reduce((sum, item) => sum + item.credits, 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          充值记录
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          共 {recharges.length} 笔 · 累计 {formatCurrency(totalAmount)} · 到账{" "}
          {totalCredits} credits
        </p>
      </div>

      {recharges.length === 0 ? (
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
                        item.status === "success"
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
                      {item.status === "success"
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
        </div>
      )}
    </div>
  )
}
