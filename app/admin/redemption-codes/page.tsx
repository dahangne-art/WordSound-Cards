"use client"

import { useEffect, useMemo, useState } from "react"
import { Copy, Loader2, Ticket, TicketX } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PaginationControls } from "@/components/pagination-controls"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime, parseAppDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type RedemptionRewardType = "credits" | "vip_days" | "mixed"

type RedemptionCode = {
  id: number
  code: string
  name: string
  description?: string | null
  status: string
  rewardType: RedemptionRewardType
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
  if (item.rewardVipDays > 0) parts.push(`VIP ${item.rewardVipDays} 天`)
  if (item.rewardCredits > 0) parts.push(`${item.rewardCredits} credits`)
  return parts.join(" + ") || "-"
}

function formatRewardType(type: RedemptionRewardType) {
  if (type === "vip_days") return "仅会员"
  if (type === "mixed") return "会员 + 积分"
  return "仅积分"
}

function isFutureDateTime(value?: string | null) {
  if (!value) return false
  const time = parseAppDateTime(value).getTime()
  return Number.isFinite(time) && time > Date.now()
}

function isPastDateTime(value?: string | null) {
  if (!value) return false
  const time = parseAppDateTime(value).getTime()
  return Number.isFinite(time) && time <= Date.now()
}

function formatStatus(item: RedemptionCode) {
  if (item.status !== "active") return "已作废"
  if (isFutureDateTime(item.startsAt)) return "未生效"
  if (isPastDateTime(item.expiresAt)) return "已过期"
  if (item.maxUses != null && item.usedCount >= item.maxUses) return "已用完"
  return "可兑换"
}

function formatValidWindow(item: Pick<RedemptionCode, "startsAt" | "expiresAt">) {
  if (item.startsAt && item.expiresAt) {
    return `${formatDateTime(item.startsAt)} 至 ${formatDateTime(item.expiresAt)}`
  }
  if (item.startsAt) return `${formatDateTime(item.startsAt)} 起`
  if (item.expiresAt) return `${formatDateTime(item.expiresAt)} 前`
  return "永久"
}

function parsePositiveInteger(value: string, label: string) {
  const numberValue = Number(value)
  if (!Number.isInteger(numberValue) || numberValue <= 0) {
    throw new Error(`${label}必须是大于 0 的整数`)
  }
  return numberValue
}

function parseOptionalPositiveInteger(value: string, label: string) {
  if (!value.trim()) return null
  return parsePositiveInteger(value, label)
}

export default function AdminRedemptionCodesPage() {
  const [codes, setCodes] = useState<RedemptionCode[]>([])
  const [records, setRecords] = useState<RedemptionRecord[]>([])
  const [generatedCodes, setGeneratedCodes] = useState<RedemptionCode[]>([])
  const [quantity, setQuantity] = useState("10")
  const [rewardType, setRewardType] = useState<RedemptionRewardType>("credits")
  const [rewardCredits, setRewardCredits] = useState("80")
  const [rewardVipDays, setRewardVipDays] = useState("30")
  const [maxUses, setMaxUses] = useState("1")
  const [perUserLimit, setPerUserLimit] = useState("1")
  const [startsAt, setStartsAt] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [filterCode, setFilterCode] = useState("")
  const [codesPage, setCodesPage] = useState(1)
  const [recordsPage, setRecordsPage] = useState(1)
  const [codesPagination, setCodesPagination] =
    useState<PaginationMeta | null>(null)
  const [recordsPagination, setRecordsPagination] =
    useState<PaginationMeta | null>(null)
  const [codesLoading, setCodesLoading] = useState(true)
  const [recordsLoading, setRecordsLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [voidingId, setVoidingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const generatedText = useMemo(
    () => generatedCodes.map((item) => item.code).join("\n"),
    [generatedCodes],
  )
  const needsCredits = rewardType === "credits" || rewardType === "mixed"
  const needsVipDays = rewardType === "vip_days" || rewardType === "mixed"

  function buildFilterParams(page: number) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })
    if (filterCode.trim()) params.set("code", filterCode.trim())
    return params
  }

  async function loadCodes(nextPage = codesPage) {
    setCodesLoading(true)
    setError(null)
    try {
      const params = buildFilterParams(nextPage)
      const data = await apiFetch<{
        codes: RedemptionCode[]
        pagination: PaginationMeta
      }>(`/api/admin/redemption-codes?${params.toString()}`)
      if (data.codes.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setCodesPage(previousPage)
        await loadCodes(previousPage)
        return
      }
      setCodes(data.codes)
      setCodesPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换码加载失败")
    } finally {
      setCodesLoading(false)
    }
  }

  async function loadRecords(nextPage = recordsPage) {
    setRecordsLoading(true)
    setError(null)
    try {
      const params = buildFilterParams(nextPage)
      const data = await apiFetch<{
        records: RedemptionRecord[]
        pagination: PaginationMeta
      }>(`/api/admin/redemption-records?${params.toString()}`)
      if (
        data.records.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setRecordsPage(previousPage)
        await loadRecords(previousPage)
        return
      }
      setRecords(data.records)
      setRecordsPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换记录加载失败")
    } finally {
      setRecordsLoading(false)
    }
  }

  async function loadData(nextCodesPage = codesPage, nextRecordsPage = recordsPage) {
    await Promise.all([
      loadCodes(nextCodesPage),
      loadRecords(nextRecordsPage),
    ])
  }

  useEffect(() => {
    void loadData()
  }, [])

  async function createCodes() {
    let payload: {
      quantity: number
      rewardType: RedemptionRewardType
      rewardCredits: number
      rewardVipDays: number
      maxUses: number | null
      perUserLimit: number
      startsAt: string | null
      expiresAt: string | null
    } | null = null

    try {
      const count = parsePositiveInteger(quantity, "生成数量")
      if (count > 500) {
        setError("单次最多生成 500 个兑换码")
        return
      }

      const credits = needsCredits
        ? parsePositiveInteger(rewardCredits, "每个码 credits")
        : 0
      const vipDays = needsVipDays
        ? parsePositiveInteger(rewardVipDays, "会员天数")
        : 0
      const totalMaxUses = parseOptionalPositiveInteger(maxUses, "总可兑换次数")
      const userLimit = parsePositiveInteger(perUserLimit, "每用户限制")
      const startValue = startsAt || null
      const expireValue = expiresAt || null

      if (startValue && expireValue) {
        const startTime = parseAppDateTime(startValue).getTime()
        const expireTime = parseAppDateTime(expireValue).getTime()
        if (
          !Number.isFinite(startTime) ||
          !Number.isFinite(expireTime) ||
          expireTime <= startTime
        ) {
          setError("过期时间必须晚于生效时间")
          return
        }
      }

      payload = {
        quantity: count,
        rewardType,
        rewardCredits: credits,
        rewardVipDays: vipDays,
        maxUses: totalMaxUses,
        perUserLimit: userLimit,
        startsAt: startValue,
        expiresAt: expireValue,
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "兑换码配置不正确")
      return
    }
    if (!payload) return

    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      const data = await apiFetch<{ codes: RedemptionCode[] }>(
        "/api/admin/redemption-codes",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      )
      setGeneratedCodes(data.codes)
      setNotice(`已生成 ${data.codes.length} 个兑换码，每个可兑换 ${formatReward(payload)}`)
      setCodesPage(1)
      await loadCodes(1)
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
      await loadCodes(codesPage)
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
          批量生成积分、会员或组合权益兑换码；作废后兑换码会立即失效，历史记录保留。
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="mb-4 text-sm font-medium">批量生成权益兑换码</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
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
            <Label htmlFor="redemption-reward-type">权益类型</Label>
            <Select
              value={rewardType}
              onValueChange={(value) => setRewardType(value as RedemptionRewardType)}
            >
              <SelectTrigger id="redemption-reward-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="credits">仅积分</SelectItem>
                <SelectItem value="vip_days">仅会员（VIP 月卡）</SelectItem>
                <SelectItem value="mixed">会员 + 积分</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {needsCredits ? (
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
          ) : null}
          {needsVipDays ? (
            <div className="space-y-2">
              <Label htmlFor="redemption-vip-days">会员天数</Label>
              <Input
                id="redemption-vip-days"
                type="number"
                min={1}
                value={rewardVipDays}
                onChange={(event) => setRewardVipDays(event.target.value)}
                placeholder="18 元 VIP 月卡填 30"
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="redemption-max-uses">总可兑换次数</Label>
            <Input
              id="redemption-max-uses"
              type="number"
              min={1}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value)}
              placeholder="留空表示不限"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="redemption-per-user-limit">每用户限制</Label>
            <Input
              id="redemption-per-user-limit"
              type="number"
              min={1}
              value={perUserLimit}
              onChange={(event) => setPerUserLimit(event.target.value)}
              placeholder="例如 1"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="redemption-starts-at">生效时间</Label>
            <Input
              id="redemption-starts-at"
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="redemption-expires-at">过期时间</Label>
            <Input
              id="redemption-expires-at"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </div>
        </div>
        <Button
          type="button"
          className="mt-4 md:w-fit"
          disabled={submitting}
          onClick={() => void createCodes()}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              生成中
            </>
          ) : (
            <>
              <Ticket className="h-4 w-4" />
              生成兑换码
            </>
          )}
        </Button>
        <p className="mt-3 text-xs text-muted-foreground">
          当前 18 元 VIP 月卡对应 30 天；如果要复刻月卡赠送的 200 credits，请选择“会员 + 积分”并填 200。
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
        <Button
          type="button"
          onClick={() => {
            setCodesPage(1)
            setRecordsPage(1)
            void loadData(1, 1)
          }}
        >
          筛选
        </Button>
      </div>

      {codesLoading || recordsLoading ? (
        <div className="text-sm text-muted-foreground">正在加载兑换码...</div>
      ) : null}

      <section className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>兑换码</TableHead>
              <TableHead>权益类型</TableHead>
              <TableHead>权益</TableHead>
              <TableHead>使用</TableHead>
              <TableHead>每用户</TableHead>
              <TableHead>有效期</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {codes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无兑换码
                </TableCell>
              </TableRow>
            ) : (
              codes.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.code}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatRewardType(item.rewardType)}
                  </TableCell>
                  <TableCell>{formatReward(item)}</TableCell>
                  <TableCell className="tabular-nums">
                    {item.usedCount} / {item.maxUses ?? "不限"}
                  </TableCell>
                  <TableCell className="tabular-nums">{item.perUserLimit}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatValidWindow(item)}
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
        {codesPagination ? (
          <PaginationControls
            pagination={codesPagination}
            disabled={codesLoading}
            onPageChange={(nextPage) => {
              setCodesPage(nextPage)
              void loadCodes(nextPage)
            }}
          />
        ) : null}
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
        {recordsPagination ? (
          <PaginationControls
            pagination={recordsPagination}
            disabled={recordsLoading}
            onPageChange={(nextPage) => {
              setRecordsPage(nextPage)
              void loadRecords(nextPage)
            }}
          />
        ) : null}
      </section>
    </div>
  )
}
