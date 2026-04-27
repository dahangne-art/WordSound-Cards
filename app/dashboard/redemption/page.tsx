"use client"

import { useEffect, useState } from "react"
import { Check, Loader2, Ticket } from "lucide-react"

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
import { useAuth } from "@/lib/auth-context"
import { formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type RedemptionRecord = {
  id: string
  recordNo: string
  code: string
  rewardCredits: number
  rewardVipDays: number
  createdAt: string
}

function createRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function formatReward(record: Pick<RedemptionRecord, "rewardCredits" | "rewardVipDays">) {
  const parts = []
  if (record.rewardVipDays > 0) parts.push(`VIP ${record.rewardVipDays} 天`)
  if (record.rewardCredits > 0) parts.push(`${record.rewardCredits} credits`)
  return parts.length ? parts.join(" + ") : "-"
}

export default function RedemptionPage() {
  const { refresh } = useAuth()

  const [code, setCode] = useState("")
  const [records, setRecords] = useState<RedemptionRecord[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [loadingRecords, setLoadingRecords] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function loadRecords(nextPage = page) {
    setLoadingRecords(true)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{
        records: RedemptionRecord[]
        pagination: PaginationMeta
      }>(
        `/api/redemption-codes/records?${params.toString()}`,
      )
      if (
        data.records.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadRecords(previousPage)
        return
      }
      setRecords(data.records)
      setPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换记录加载失败")
    } finally {
      setLoadingRecords(false)
    }
  }

  useEffect(() => {
    void loadRecords()
  }, [])

  async function redeem() {
    const normalized = code.trim().toUpperCase()
    if (!normalized) {
      setError("请输入兑换码")
      return
    }

    setSubmitting(true)
    setSuccess(null)
    setError(null)

    try {
      const data = await apiFetch<{
        record: RedemptionRecord
      }>("/api/redemption-codes/redeem", {
        method: "POST",
        body: JSON.stringify({
          code: normalized,
          requestId: createRequestId(),
        }),
      })

      setCode("")
      setSuccess(`兑换成功，已到账 ${formatReward(data.record)}`)
      setPage(1)
      await Promise.allSettled([refresh(), loadRecords(1)])
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换失败")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          兑换码
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          输入活动兑换码后，权益会自动发放到当前账户。
        </p>
      </div>

      {success ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <Check className="h-4 w-4 text-foreground/70" />
          {success}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="请输入兑换码"
            disabled={submitting}
            autoComplete="off"
            className="font-mono"
          />
          <Button
            type="button"
            disabled={submitting}
            className="shrink-0"
            onClick={() => void redeem()}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                兑换中
              </>
            ) : (
              <>
                <Ticket className="h-4 w-4" />
                立即兑换
              </>
            )}
          </Button>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>兑换码</TableHead>
              <TableHead>权益</TableHead>
              <TableHead>兑换时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loadingRecords ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  正在加载兑换记录…
                </TableCell>
              </TableRow>
            ) : records.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无兑换记录
                </TableCell>
              </TableRow>
            ) : (
              records.map((record) => (
                <TableRow key={record.recordNo}>
                  <TableCell className="font-mono text-xs">{record.code}</TableCell>
                  <TableCell>{formatReward(record)}</TableCell>
                  <TableCell>{formatDateTime(record.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {pagination ? (
          <PaginationControls
            pagination={pagination}
            disabled={loadingRecords}
            onPageChange={(nextPage) => {
              setPage(nextPage)
              void loadRecords(nextPage)
            }}
          />
        ) : null}
      </section>
    </div>
  )
}
