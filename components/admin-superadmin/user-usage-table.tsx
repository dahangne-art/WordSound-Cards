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
import type { SuperadminUserUsage } from "@/types/superadmin"

function formatFen(amountFen: number) {
  return `¥${(amountFen / 100).toFixed(2)}`
}

function formatOptionalDate(value?: string | null) {
  return value ? formatDateTime(value) : "-"
}

function statusLabel(status: string) {
  return status === "active" ? "启用" : "禁用"
}

export function UserUsageTable({ users }: { users: SuperadminUserUsage[] }) {
  if (!users.length) {
    return (
      <div className="rounded-[8px] border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
        暂无用户使用数据
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-[8px] border border-border bg-card">
      <Table className="min-w-[1180px]">
        <TableHeader>
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>会员</TableHead>
            <TableHead className="text-right">余额</TableHead>
            <TableHead className="text-right">充值</TableHead>
            <TableHead className="text-right">消耗</TableHead>
            <TableHead className="text-right">收入</TableHead>
            <TableHead className="text-right">订单</TableHead>
            <TableHead className="text-right">生成</TableHead>
            <TableHead className="text-right">失败</TableHead>
            <TableHead>最近活跃</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.userId}>
              <TableCell>
                <div className="max-w-[260px]">
                  <div className="break-words font-medium">
                    {user.name || "未命名用户"}
                  </div>
                  <div className="break-words text-xs text-muted-foreground">
                    {user.email}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Badge
                  variant={user.status === "active" ? "secondary" : "outline"}
                >
                  {statusLabel(user.status)}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-1">
                  <Badge variant={user.isVipActive ? "default" : "outline"}>
                    {user.isVipActive ? user.vipTier : "free"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatOptionalDate(user.vipExpireAt)}
                  </span>
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <div>{user.wallet.availableCredits}</div>
                <div className="text-xs text-muted-foreground">
                  每日 {user.wallet.dailyGiftCredits} / 长期{" "}
                  {user.wallet.longTermCredits}
                </div>
                {user.wallet.dailyGiftDate ? (
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {user.wallet.dailyGiftDate}
                  </div>
                ) : null}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {user.wallet.totalRechargedCredits}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {user.wallet.totalConsumedCredits}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatFen(user.orders.paidAmountFen)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {user.orders.paidOrders}/{user.orders.totalOrders}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {user.generations.total}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {user.generations.failed}
              </TableCell>
              <TableCell>
                <div className="whitespace-nowrap text-sm">
                  {formatDateTime(user.recentActivityAt)}
                </div>
                <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">
                  注册 {formatDateTime(user.registeredAt)}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
