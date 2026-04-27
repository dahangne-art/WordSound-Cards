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

type InvitationCode = {
  id: number
  code: string
  name?: string | null
  status: string
  ownerUserId?: number | null
  ownerEmail?: string | null
  inviteeRewardCredits: number
  inviterRewardCredits: number
  maxUses?: number | null
  usedCount: number
  startsAt?: string | null
  expiresAt?: string | null
  createdAt: string
}

type InvitationRecord = {
  id: number
  recordNo: string
  inviteCode: string
  inviterUserId?: number | null
  inviterEmail?: string | null
  inviteeUserId: number
  inviteeRewardCredits: number
  inviterRewardCredits: number
  status: string
  createdAt: string
}

const emptyForm = {
  code: "",
  name: "",
  inviteeRewardCredits: "8",
  inviterRewardCredits: "0",
  maxUses: "",
  startsAt: "",
  expiresAt: "",
}

export default function AdminInvitationCodesPage() {
  const [codes, setCodes] = useState<InvitationCode[]>([])
  const [records, setRecords] = useState<InvitationRecord[]>([])
  const [form, setForm] = useState(emptyForm)
  const [filterCode, setFilterCode] = useState("")
  const [codesPage, setCodesPage] = useState(1)
  const [recordsPage, setRecordsPage] = useState(1)
  const [codesPagination, setCodesPagination] =
    useState<PaginationMeta | null>(null)
  const [recordsPagination, setRecordsPagination] =
    useState<PaginationMeta | null>(null)
  const [codesLoading, setCodesLoading] = useState(true)
  const [recordsLoading, setRecordsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
        codes: InvitationCode[]
        pagination: PaginationMeta
      }>(`/api/admin/invitation-codes?${params.toString()}`)
      if (data.codes.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setCodesPage(previousPage)
        await loadCodes(previousPage)
        return
      }
      setCodes(data.codes)
      setCodesPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "邀请码加载失败")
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
        records: InvitationRecord[]
        pagination: PaginationMeta
      }>(`/api/admin/invitation-records?${params.toString()}`)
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
      setError(err instanceof Error ? err.message : "邀请记录加载失败")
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

  async function createCode() {
    await apiFetch("/api/admin/invitation-codes", {
      method: "POST",
      body: JSON.stringify({
        code: form.code.trim() || undefined,
        name: form.name.trim() || undefined,
        inviteeRewardCredits: Number(form.inviteeRewardCredits || 0),
        inviterRewardCredits: Number(form.inviterRewardCredits || 0),
        maxUses: form.maxUses ? Number(form.maxUses) : null,
        startsAt: form.startsAt || null,
        expiresAt: form.expiresAt || null,
      }),
    })
    setForm(emptyForm)
    setCodesPage(1)
    await loadCodes(1)
  }

  async function updateCode(item: InvitationCode, body: Record<string, unknown>) {
    await apiFetch(`/api/admin/invitation-codes/${item.id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    })
    await loadCodes(codesPage)
  }

  async function editCode(item: InvitationCode) {
    const inviteeRewardCredits = window.prompt(
      "新用户奖励 credits",
      String(item.inviteeRewardCredits),
    )
    if (inviteeRewardCredits === null) return
    const inviterRewardCredits = window.prompt(
      "邀请人奖励 credits",
      String(item.inviterRewardCredits),
    )
    if (inviterRewardCredits === null) return
    const maxUses = window.prompt(
      "总使用上限，留空表示不限",
      item.maxUses === null ? "" : String(item.maxUses),
    )
    if (maxUses === null) return
    const expiresAt = window.prompt(
      "失效时间，留空表示不过期",
      item.expiresAt ?? "",
    )
    if (expiresAt === null) return

    await updateCode(item, {
      inviteeRewardCredits: Number(inviteeRewardCredits),
      inviterRewardCredits: Number(inviterRewardCredits),
      maxUses: maxUses ? Number(maxUses) : null,
      expiresAt: expiresAt || null,
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          邀请码管理
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          创建渠道邀请码，查看邀请码使用次数和邀请记录。
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="mb-4 text-sm font-medium">新增渠道邀请码</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Input
            placeholder="邀请码，留空自动生成"
            value={form.code}
            onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
          />
          <Input
            placeholder="名称"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
          <Input
            placeholder="新用户奖励 credits"
            value={form.inviteeRewardCredits}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, inviteeRewardCredits: e.target.value }))
            }
          />
          <Input
            placeholder="邀请人奖励 credits"
            value={form.inviterRewardCredits}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, inviterRewardCredits: e.target.value }))
            }
          />
          <Input
            placeholder="总使用上限"
            value={form.maxUses}
            onChange={(e) => setForm((prev) => ({ ...prev, maxUses: e.target.value }))}
          />
          <Input
            placeholder="生效时间"
            value={form.startsAt}
            onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
          />
          <Input
            placeholder="失效时间"
            value={form.expiresAt}
            onChange={(e) => setForm((prev) => ({ ...prev, expiresAt: e.target.value }))}
          />
        </div>
        <Button className="mt-4" onClick={() => void createCode()}>
          新增邀请码
        </Button>
      </section>

      <div className="flex gap-3">
        <Input
          value={filterCode}
          onChange={(e) => setFilterCode(e.target.value.toUpperCase())}
          placeholder="按邀请码筛选"
        />
        <Button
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
        <div className="text-sm text-muted-foreground">正在加载邀请码…</div>
      ) : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>邀请码</TableHead>
              <TableHead>名称/归属</TableHead>
              <TableHead>奖励</TableHead>
              <TableHead>使用</TableHead>
              <TableHead>有效期</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {codes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无邀请码
                </TableCell>
              </TableRow>
            ) : (
              codes.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.code}</TableCell>
                  <TableCell>
                    <div>{item.name || "用户邀请码"}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.ownerEmail || "渠道码"}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    新 +{item.inviteeRewardCredits} / 邀 +{item.inviterRewardCredits}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {item.usedCount} / {item.maxUses ?? "不限"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {item.expiresAt ? formatDateTime(item.expiresAt) : "不过期"}
                  </TableCell>
                  <TableCell>{item.status}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => void editCode(item)}>
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void updateCode(item, {
                            status: item.status === "active" ? "inactive" : "active",
                          })
                        }
                      >
                        {item.status === "active" ? "停用" : "启用"}
                      </Button>
                    </div>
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
              <TableHead>记录号</TableHead>
              <TableHead>邀请码</TableHead>
              <TableHead>邀请人</TableHead>
              <TableHead>被邀请用户</TableHead>
              <TableHead>奖励</TableHead>
              <TableHead>时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  暂无邀请记录
                </TableCell>
              </TableRow>
            ) : (
              records.map((record) => (
                <TableRow key={record.recordNo}>
                  <TableCell className="font-mono text-xs">{record.recordNo}</TableCell>
                  <TableCell className="font-mono text-xs">{record.inviteCode}</TableCell>
                  <TableCell>{record.inviterEmail || "渠道码"}</TableCell>
                  <TableCell className="tabular-nums">{record.inviteeUserId}</TableCell>
                  <TableCell className="text-xs">
                    新 +{record.inviteeRewardCredits} / 邀 +{record.inviterRewardCredits}
                  </TableCell>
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
