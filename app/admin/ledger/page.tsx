"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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

type LedgerItem = {
  id: number
  ledgerNo: string
  email: string
  changeType: string
  direction: string
  credits: number
  balanceBefore: number
  balanceAfter: number
  remark?: string | null
  createdAt: string
}

export default function AdminLedgerPage() {
  const [email, setEmail] = useState("")
  const [changeType, setChangeType] = useState("")
  const [ledger, setLedger] = useState<LedgerItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadLedger() {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (email.trim()) params.set("email", email.trim())
      if (changeType.trim()) params.set("changeType", changeType.trim())
      const data = await apiFetch<{ ledger: LedgerItem[] }>(
        `/api/admin/ledger${params.toString() ? `?${params.toString()}` : ""}`,
      )
      setLedger(data.ledger)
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
          placeholder="变动类型，如 recharge"
        />
        <Button onClick={() => void loadLedger()}>筛选</Button>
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
                <TableCell className="tabular-nums">{item.balanceBefore}</TableCell>
                <TableCell className="tabular-nums">{item.balanceAfter}</TableCell>
                <TableCell>{item.remark || "-"}</TableCell>
                <TableCell>{formatDateTime(item.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
