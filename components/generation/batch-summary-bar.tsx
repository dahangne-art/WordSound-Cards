"use client"

import Link from "next/link"

export function BatchSummaryBar({
  count,
  cost,
  balance,
  ready,
  signedIn,
  invalidMessage,
  detailMessage,
}: {
  count: number
  cost: number
  balance: number
  ready: boolean
  signedIn: boolean
  invalidMessage?: string | null
  detailMessage?: string | null
}) {
  if (!signedIn || !ready) {
    return (
      <p className="mt-2 text-xs text-muted-foreground/70">
        登录后可查看余额并提交批量生成。
      </p>
    )
  }

  const insufficient = count > 0 && balance < cost
  const shortage = Math.max(cost - balance, 0)

  return (
    <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground/75">
      <span>已识别 {count} 个主题</span>
      <span>·</span>
      <span>预计消耗 {cost} credits</span>
      {detailMessage ? (
        <>
          <span>·</span>
          <span>{detailMessage}</span>
        </>
      ) : null}
      <span>·</span>
      <span>当前余额 {balance} credits</span>
      {insufficient ? (
        <>
          <span>·</span>
          <span className="text-destructive">还差 {shortage} credits</span>
          <Link
            href="/dashboard/recharge"
            className="font-medium underline underline-offset-2 hover:text-foreground"
          >
            去充值
          </Link>
        </>
      ) : null}
      {!insufficient && invalidMessage ? (
        <>
          <span>·</span>
          <span className="text-destructive">{invalidMessage}</span>
        </>
      ) : null}
    </div>
  )
}
