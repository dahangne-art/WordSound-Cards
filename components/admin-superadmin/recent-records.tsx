import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDateTime } from "@/lib/format"
import type {
  SuperadminRecentGeneration,
  SuperadminRecentOrder,
} from "@/types/superadmin"

function formatFen(amountFen: number) {
  return `¥${(amountFen / 100).toFixed(2)}`
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="rounded-[8px] border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
      {label}
    </div>
  )
}

function RecentOrdersTable({ orders }: { orders: SuperadminRecentOrder[] }) {
  if (!orders.length) return <EmptyState label="暂无最近订单" />

  return (
    <div className="overflow-x-auto rounded-[8px] border border-border bg-card">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead>订单</TableHead>
            <TableHead>用户</TableHead>
            <TableHead>类型</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="text-right">金额</TableHead>
            <TableHead>时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.id}>
              <TableCell className="font-mono text-xs">{order.orderNo}</TableCell>
              <TableCell className="max-w-[220px] break-words">
                {order.email}
              </TableCell>
              <TableCell>{order.orderType}</TableCell>
              <TableCell>
                <Badge variant={order.status === "paid" ? "default" : "outline"}>
                  {order.status}
                </Badge>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatFen(order.amountFen)}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {formatDateTime(order.paidAt || order.createdAt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function RecentGenerationsTable({
  generations,
  emptyLabel,
}: {
  generations: SuperadminRecentGeneration[]
  emptyLabel: string
}) {
  if (!generations.length) return <EmptyState label={emptyLabel} />

  return (
    <div className="overflow-x-auto rounded-[8px] border border-border bg-card">
      <Table className="min-w-[560px]">
        <TableHeader>
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>图片</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {generations.map((generation) => (
            <TableRow key={generation.id}>
              <TableCell className="max-w-[200px] break-words">
                <div className="font-medium">{generation.email}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDateTime(generation.createdAt)}
                </div>
              </TableCell>
              <TableCell>
                {generation.imageUrl ? (
                  <img
                    alt={generation.topic}
                    className="h-24 w-24 rounded-[8px] border border-border object-cover"
                    loading="lazy"
                    src={generation.imageUrl}
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-[8px] border border-dashed border-border text-xs text-muted-foreground">
                    暂无图片
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function RecentRecords({
  orders,
  generations,
}: {
  orders: SuperadminRecentOrder[]
  generations: SuperadminRecentGeneration[]
}) {
  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-normal">最近记录</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          最近订单和最近成功生成记录。
        </p>
      </div>

      <div className="space-y-5">
        <div className="space-y-3">
          <h3 className="text-sm font-medium">最近订单</h3>
          <RecentOrdersTable orders={orders} />
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-medium">最近生成</h3>
          <RecentGenerationsTable
            emptyLabel="暂无最近生成"
            generations={generations}
          />
        </div>
      </div>
    </section>
  )
}
