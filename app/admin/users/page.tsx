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

type AdminUser = {
  id?: string
  email?: string
  name?: string
  role?: string
  status?: string
  vipTier?: string
  vipExpireAt?: string | null
  createdAt?: string
  updatedAt?: string
  wallet?: {
    availableCredits: number
    dailyGiftCredits?: number
    longTermCredits?: number
    dailyGiftDate?: string | null
    totalRechargedCredits: number
    totalConsumedCredits: number
  }
}

export default function AdminUsersPage() {
  const [keyword, setKeyword] = useState("")
  const [users, setUsers] = useState<AdminUser[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadUsers(email = keyword, nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      if (email.trim()) params.set("email", email.trim())
      const data = await apiFetch<{
        users: AdminUser[]
        pagination: PaginationMeta
      }>(`/api/admin/users?${params.toString()}`)
      if (data.users.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadUsers(email, previousPage)
        return
      }
      setUsers(data.users)
      setPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "用户列表加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadUsers()
  }, [])

  async function toggleStatus(user: AdminUser) {
    if (!user.id) return
    const nextStatus = user.status === "active" ? "disabled" : "active"
    await apiFetch("/api/admin/users/" + user.id + "/status", {
      method: "POST",
      body: JSON.stringify({
        status: nextStatus,
      }),
    })
    await loadUsers(keyword, page)
  }

  async function adjustWallet(user: AdminUser) {
    if (!user.id) return
    const rawCredits = window.prompt("请输入调整积分数量（正整数）")
    if (!rawCredits) return
    const rawDirection = window.prompt("输入 in 加分，输入 out 减分", "in")
    if (!rawDirection) return
    const remark = window.prompt("请输入备注", "后台人工调整")
    if (!remark) return

    await apiFetch("/api/admin/wallet/adjust", {
      method: "POST",
      body: JSON.stringify({
        userId: user.id,
        direction: rawDirection === "out" ? "out" : "in",
        credits: Number(rawCredits),
        remark,
      }),
    })

    await loadUsers(keyword, page)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          用户管理
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看用户余额、状态，并进行人工调账或账号启停。
        </p>
      </div>

      <div className="flex gap-3">
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="按邮箱搜索"
        />
        <Button
          onClick={() => {
            setPage(1)
            void loadUsers(keyword, 1)
          }}
        >
          搜索
        </Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载用户列表…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>用户</TableHead>
              <TableHead>角色</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>会员等级</TableHead>
              <TableHead>会员到期</TableHead>
              <TableHead>余额</TableHead>
              <TableHead>累计充值</TableHead>
              <TableHead>累计消耗</TableHead>
              <TableHead>注册时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <div className="font-medium">{user.name || "-"}</div>
                  <div className="text-xs text-muted-foreground">{user.email}</div>
                </TableCell>
                <TableCell>{user.role}</TableCell>
                <TableCell>{user.status === "active" ? "启用" : "禁用"}</TableCell>
                <TableCell>{user.vipTier || "free"}</TableCell>
                <TableCell>
                  {user.vipExpireAt ? formatDateTime(user.vipExpireAt) : "-"}
                </TableCell>
                <TableCell className="tabular-nums">
                  <div>{user.wallet?.availableCredits ?? 0}</div>
                  <div className="text-xs text-muted-foreground">
                    每日 {user.wallet?.dailyGiftCredits ?? 0} / 长期{" "}
                    {user.wallet?.longTermCredits ??
                      Math.max(
                        0,
                        (user.wallet?.availableCredits ?? 0) -
                          (user.wallet?.dailyGiftCredits ?? 0),
                      )}
                  </div>
                  {user.wallet?.dailyGiftDate ? (
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {user.wallet.dailyGiftDate}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="tabular-nums">
                  {user.wallet?.totalRechargedCredits ?? 0}
                </TableCell>
                <TableCell className="tabular-nums">
                  {user.wallet?.totalConsumedCredits ?? 0}
                </TableCell>
                <TableCell>
                  {user.createdAt ? formatDateTime(user.createdAt) : "-"}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void adjustWallet(user)}
                    >
                      调账
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void toggleStatus(user)}
                    >
                      {user.status === "active" ? "禁用" : "启用"}
                    </Button>
                  </div>
                </TableCell>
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
              void loadUsers(keyword, nextPage)
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
