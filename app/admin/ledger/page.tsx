"use client"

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
import { formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type LedgerItem = {
  id: number
  ledgerNo: string
  email: string
  changeType: string
  direction: string
  credits: number
  dailyGiftCredits?: number
  permanentCredits?: number
  dailyGiftDate?: string | null
  balanceBefore: number
  balanceAfter: number
  remark?: string | null
  createdAt: string
}

export default function AdminLedgerPage() {
  const [email, setEmail] = useState("")
  const [changeType, setChangeType] = useState("")
  const [ledger, setLedger] = useState<LedgerItem[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadLedger(nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set("page", String(nextPage))
      params.set("pageSize", String(PAGE_SIZE))
      if (email.trim()) params.set("email", email.trim())
      if (changeType.trim()) params.set("changeType", changeType.trim())
      const data = await apiFetch<{
        ledger: LedgerItem[]
        pagination: PaginationMeta
      }>(
        `/api/admin/ledger${params.toString() ? `?${params.toString()}` : ""}`,
      )
      if (data.ledger.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadLedger(previousPage)
        return
      }
      setLedger(data.ledger)
      setPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "账本加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadLedger()
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          积分账本
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看每一笔积分变动的来源、前后余额和备注。
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="用户邮箱"
        />
        <Input
          value={changeType}
          onChange={(e) => setChangeType(e.target.value)}
          list="ledger-change-type-options"
          placeholder="变动类型，如 recharge"
        />
        <datalist id="ledger-change-type-options">
          <option value="daily_login_gift" />
          <option value="daily_login_gift_expire" />
          <option value="register_gift_backfill" />
          <option value="recharge" />
          <option value="generation_consume" />
          <option value="generation_refund" />
        </datalist>
        <Button
          onClick={() => {
            setPage(1)
            void loadLedger(1)
          }}
        >
          筛选
        </Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载积分账本…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>流水号</TableHead>
              <TableHead>用户</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>方向</TableHead>
              <TableHead>积分</TableHead>
              <TableHead>每日/长期</TableHead>
              <TableHead>变动前</TableHead>
              <TableHead>变动后</TableHead>
              <TableHead>备注</TableHead>
              <TableHead>时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ledger.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-mono text-xs">{item.ledgerNo}</TableCell>
                <TableCell>{item.email}</TableCell>
                <TableCell>{item.changeType}</TableCell>
                <TableCell>{item.direction}</TableCell>
                <TableCell className="tabular-nums">{item.credits}</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  每日 {item.dailyGiftCredits ?? 0} / 长期{" "}
                  {item.permanentCredits ?? item.credits}
                  {item.dailyGiftDate ? (
                    <span className="block font-mono">{item.dailyGiftDate}</span>
                  ) : null}
                </TableCell>
                <TableCell className="tabular-nums">{item.balanceBefore}</TableCell>
                <TableCell className="tabular-nums">{item.balanceAfter}</TableCell>
                <TableCell>{item.remark || "-"}</TableCell>
                <TableCell>{formatDateTime(item.createdAt)}</TableCell>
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
              void loadLedger(nextPage)
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
