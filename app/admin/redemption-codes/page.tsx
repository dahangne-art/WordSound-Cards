"use client"

import { useEffect, useMemo, useState } from "react"
import { Copy, Loader2, TicketX } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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

type RedemptionCode = {
  id: number
  code: string
  name: string
  description?: string | null
  status: string
  rewardType: "credits" | "vip_days" | "mixed"
  rewardCredits: number
  rewardVipDays: number
  maxUses?: number | null
  usedCount: number
  perUserLimit: number
  startsAt?: string | null
  expiresAt?: string | null
  createdAt: string
}

type RedemptionRecord = {
  id: number
  recordNo: string
  code: string
  userId: number
  email?: string | null
  rewardCredits: number
  rewardVipDays: number
  requestId?: string | null
  clientIp?: string | null
  createdAt: string
}

function formatReward(item: Pick<RedemptionCode | RedemptionRecord, "rewardCredits" | "rewardVipDays">) {
  const parts = []
  if (item.rewardCredits > 0) parts.push(`${item.rewardCredits} credits`)
  if (item.rewardVipDays > 0) parts.push(`VIP ${item.rewardVipDays} 天`)
  return parts.join(" + ") || "-"
}

function formatStatus(item: RedemptionCode) {
  if (item.status !== "active") return "已作废"
  if (item.maxUses != null && item.usedCount >= item.maxUses) return "已使用"
  return "可兑换"
}

export default function AdminRedemptionCodesPage() {
  const [codes, setCodes] = useState<RedemptionCode[]>([])
  const [records, setRecords] = useState<RedemptionRecord[]>([])
  const [generatedCodes, setGeneratedCodes] = useState<RedemptionCode[]>([])
  const [quantity, setQuantity] = useState("10")
  const [rewardCredits, setRewardCredits] = useState("80")
  const [filterCode, setFilterCode] = useState("")
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [voidingId, setVoidingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const generatedText = useMemo(
    () => generatedCodes.map((item) => item.code).join("\n"),
    [generatedCodes],
  )

  async function loadData() {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (filterCode.trim()) params.set("code", filterCode.trim())
      const [codesData, recordsData] = await Promise.all([
        apiFetch<{ codes: RedemptionCode[] }>(
          `/api/admin/redemption-codes${params.toString() ? `?${params}` : ""}`,
        ),
        apiFetch<{ records: RedemptionRecord[] }>(
          `/api/admin/redemption-records${params.toString() ? `?${params}` : ""}`,
        ),
      ])
      setCodes(codesData.codes)
      setRecords(recordsData.records)
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换码数据加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  async function createCodes() {
    const count = Number(quantity)
    const credits = Number(rewardCredits)
    if (!Number.isInteger(count) || count <= 0) {
      setError("请填写要生成的兑换码数量")
      return
    }
    if (!Number.isInteger(credits) || credits <= 0) {
      setError("请填写每个兑换码包含的 credits")
      return
    }

    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      const data = await apiFetch<{ codes: RedemptionCode[] }>(
        "/api/admin/redemption-codes",
        {
          method: "POST",
          body: JSON.stringify({
            quantity: count,
            rewardCredits: credits,
          }),
        },
      )
      setGeneratedCodes(data.codes)
      setNotice(`已生成 ${data.codes.length} 个兑换码，每个 ${credits} credits`)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换码生成失败")
    } finally {
      setSubmitting(false)
    }
  }

  async function copyGeneratedCodes() {
    if (!generatedText) return
    await navigator.clipboard.writeText(generatedText)
    setNotice("本次生成的兑换码已复制")
  }

  async function voidCode(item: RedemptionCode) {
    if (item.status !== "active") return
    const confirmed = window.confirm(`确定作废兑换码 ${item.code} 吗？作废后用户不能再兑换。`)
    if (!confirmed) return

    setVoidingId(item.id)
    setError(null)
    setNotice(null)
    try {
      await apiFetch(`/api/admin/redemption-codes/${item.id}`, {
        method: "DELETE",
      })
      setNotice(`兑换码 ${item.code} 已作废`)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换码作废失败")
    } finally {
      setVoidingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          兑换码管理
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          批量生成积分兑换码；作废后兑换码会立即失效，历史记录保留。
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="mb-4 text-sm font-medium">批量生成兑换码</div>
        <div className="grid gap-3 md:grid-cols-[180px_220px_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="redemption-quantity">生成数量</Label>
            <Input
              id="redemption-quantity"
              type="number"
              min={1}
              max={500}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="例如 10"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="redemption-credits">每个码 credits</Label>
            <Input
              id="redemption-credits"
              type="number"
              min={1}
              value={rewardCredits}
              onChange={(event) => setRewardCredits(event.target.value)}
              placeholder="例如 80"
            />
          </div>
          <Button
            type="button"
            className="md:w-fit"
            disabled={submitting}
            onClick={() => void createCodes()}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                生成中
              </>
            ) : (
              "生成兑换码"
            )}
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          例如：生成数量 10、每个码 80 credits，会生成 10 个兑换码，每个兑换码可兑换 80 credits。
        </p>
      </section>

      {notice ? (
        <div className="rounded-lg border border-border bg-card px-4 py-3 text-sm">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {generatedCodes.length > 0 ? (
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="text-sm font-medium">本次生成</div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copyGeneratedCodes()}
            >
              <Copy className="h-4 w-4" />
              复制全部
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {generatedCodes.map((item) => (
              <div
                key={item.id}
                className="rounded-md border border-border bg-background px-3 py-2 font-mono text-sm"
              >
                {item.code}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="flex gap-3">
        <Input
          value={filterCode}
          onChange={(event) => setFilterCode(event.target.value.toUpperCase())}
          placeholder="按兑换码筛选"
        />
        <Button type="button" onClick={() => void loadData()}>
          筛选
        </Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载兑换码...</div> : null}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>兑换码</TableHead>
              <TableHead>权益</TableHead>
              <TableHead>使用</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {codes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无兑换码
                </TableCell>
              </TableRow>
            ) : (
              codes.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.code}</TableCell>
                  <TableCell>{formatReward(item)}</TableCell>
                  <TableCell className="tabular-nums">
                    {item.usedCount} / {item.maxUses ?? "不限"}
                  </TableCell>
                  <TableCell>{formatStatus(item)}</TableCell>
                  <TableCell className="text-xs">
                    {formatDateTime(item.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={item.status !== "active" || voidingId === item.id}
                      onClick={() => void voidCode(item)}
                    >
                      {voidingId === item.id ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          作废中
                        </>
                      ) : (
                        <>
                          <TicketX className="h-4 w-4" />
                          作废
                        </>
                      )}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>兑换码</TableHead>
              <TableHead>用户</TableHead>
              <TableHead>权益</TableHead>
              <TableHead>时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无兑换记录
                </TableCell>
              </TableRow>
            ) : (
              records.map((record) => (
                <TableRow key={record.recordNo}>
                  <TableCell className="font-mono text-xs">{record.code}</TableCell>
                  <TableCell>{record.email || record.userId}</TableCell>
                  <TableCell>{formatReward(record)}</TableCell>
                  <TableCell>{formatDateTime(record.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  )
}
