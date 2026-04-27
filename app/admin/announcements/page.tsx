"use client"

import { useEffect, useState } from "react"
import { Archive, Loader2, Megaphone, Pencil, Plus, Send } from "lucide-react"

import { AnnouncementFormDialog } from "@/components/admin/announcement-form-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { AdminAnnouncement, AnnouncementStatus } from "@/types/announcement"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

function getStatusLabel(status: AnnouncementStatus) {
  if (status === "published") return "已发布"
  if (status === "archived") return "已下线"
  return "草稿"
}

function getStatusClassName(status: AnnouncementStatus) {
  if (status === "published") {
    return "border-primary/20 bg-primary/10 text-primary"
  }
  if (status === "archived") {
    return "border-border bg-muted text-muted-foreground"
  }
  return "border-border bg-secondary text-muted-foreground"
}

function formatWindow(item: AdminAnnouncement) {
  if (!item.startsAt && !item.endsAt) return "长期有效"
  if (item.startsAt && item.endsAt) {
    return `${formatDateTime(item.startsAt)} 至 ${formatDateTime(item.endsAt)}`
  }
  if (item.startsAt) return `${formatDateTime(item.startsAt)} 起`
  if (item.endsAt) return `${formatDateTime(item.endsAt)} 前`
  return "长期有效"
}

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [keyword, setKeyword] = useState("")
  const [status, setStatus] = useState("all")
  const [loading, setLoading] = useState(true)
  const [submittingId, setSubmittingId] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<AdminAnnouncement | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function loadAnnouncements(nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set("page", String(nextPage))
      params.set("pageSize", String(PAGE_SIZE))
      if (keyword.trim()) params.set("keyword", keyword.trim())
      if (status !== "all") params.set("status", status)
      const data = await apiFetch<{
        announcements: AdminAnnouncement[]
        pagination: PaginationMeta
      }>(
        `/api/admin/announcements${params.toString() ? `?${params}` : ""}`,
      )
      if (
        data.announcements.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadAnnouncements(previousPage)
        return
      }
      setAnnouncements(data.announcements)
      setPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "公告列表加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAnnouncements()
  }, [])

  function openCreateDialog() {
    setEditing(null)
    setDialogOpen(true)
  }

  function openEditDialog(item: AdminAnnouncement) {
    setEditing(item)
    setDialogOpen(true)
  }

  async function publishAnnouncement(item: AdminAnnouncement) {
    setSubmittingId(item.id)
    setError(null)
    setNotice(null)
    try {
      await apiFetch(`/api/admin/announcements/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({
          status: "published",
        }),
      })
      setNotice(`公告「${item.title}」已发布`)
      await loadAnnouncements(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : "公告发布失败")
    } finally {
      setSubmittingId(null)
    }
  }

  async function archiveAnnouncement(item: AdminAnnouncement) {
    const confirmed = window.confirm(`确定下线公告「${item.title}」吗？下线后用户不会再看到。`)
    if (!confirmed) return

    setSubmittingId(item.id)
    setError(null)
    setNotice(null)
    try {
      await apiFetch(`/api/admin/announcements/${item.id}`, {
        method: "DELETE",
      })
      setNotice(`公告「${item.title}」已下线`)
      await loadAnnouncements(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : "公告下线失败")
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            公告管理
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            维护登录后需要用户确认的公告，发布后未读用户会逐条看到弹框。
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <Plus className="h-4 w-4" />
          新建公告
        </Button>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_auto]">
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="按标题筛选"
          />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="draft">草稿</SelectItem>
              <SelectItem value="published">已发布</SelectItem>
              <SelectItem value="archived">已下线</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPage(1)
              void loadAnnouncements(1)
            }}
          >
            筛选
          </Button>
        </div>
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
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在加载公告...
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>公告</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>优先级</TableHead>
              <TableHead>展示时间</TableHead>
              <TableHead>已阅</TableHead>
              <TableHead>发布时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {announcements.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Megaphone className="h-5 w-5" />
                    暂无公告
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              announcements.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="max-w-[280px]">
                      <div className="truncate font-medium">{item.title}</div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {item.summary || item.announcementNo}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(getStatusClassName(item.status))}
                    >
                      {getStatusLabel(item.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{item.priority}</TableCell>
                  <TableCell className="max-w-[240px] text-xs">
                    {formatWindow(item)}
                    {item.requireAck ? (
                      <div className="mt-1 text-muted-foreground">必须已阅</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="tabular-nums">{item.readCount}</TableCell>
                  <TableCell className="text-xs">
                    {item.publishedAt ? formatDateTime(item.publishedAt) : "-"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={submittingId === item.id}
                        onClick={() => openEditDialog(item)}
                      >
                        <Pencil className="h-4 w-4" />
                        编辑
                      </Button>
                      {item.status !== "published" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submittingId === item.id}
                          onClick={() => void publishAnnouncement(item)}
                        >
                          <Send className="h-4 w-4" />
                          发布
                        </Button>
                      ) : null}
                      {item.status !== "archived" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submittingId === item.id}
                          onClick={() => void archiveAnnouncement(item)}
                        >
                          <Archive className="h-4 w-4" />
                          下线
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {pagination ? (
          <PaginationControls
            pagination={pagination}
            disabled={loading}
            onPageChange={(nextPage) => {
              setPage(nextPage)
              void loadAnnouncements(nextPage)
            }}
          />
        ) : null}
      </section>

      <AnnouncementFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        announcement={editing}
        onSaved={async () => {
          setNotice(editing ? "公告已保存" : "公告已创建")
          await loadAnnouncements(page)
        }}
      />
    </div>
  )
}
