"use client"

import { useEffect, useState } from "react"
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react"

import { SuperadminLogin } from "@/components/admin-superadmin/superadmin-login"
import { PaginationControls } from "@/components/pagination-controls"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { Textarea } from "@/components/ui/textarea"
import { ApiError, apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type FeedbackCaseBase = {
  id: string
  caseNo: string
  userId: string
  topic: string
  normalizedTopic: string
  sceneKey: string
  promptHash?: string | null
  style: string
  provider: string
  aspectRatio: string
  status: string
  autoRegenerationSuccessCount: number
  maxAutoRegenerations: number
  refundedCredits: number
  contactEmail?: string | null
  contactPhone?: string | null
  notifyChannel?: string | null
  notifyStatus?: string | null
  createdAt: string
  updatedAt: string
  lastReportedAt?: string | null
  followupNote?: string | null
}

type FeedbackCaseListItem = FeedbackCaseBase & {
  user: {
    id: string
    email: string
    phone?: string | null
  }
  latestGeneration: {
    id: string | null
    status?: string | null
    imageUrl?: string | null
  }
  latestEvent?: {
    problemType?: string | null
    problemNote?: string | null
    createdAt: string
  } | null
}

type FeedbackStats = {
  summary: {
    totalCases: number
    needsFollowup: number
    refundedCredits: number
    todayReports: number
  }
  topUsers: Array<{
    userId: string
    email: string
    phone?: string | null
    caseCount: number
    eventCount: number
    sceneCount: number
    needsFollowupCount: number
  }>
  topScenes: Array<{
    normalizedTopic: string
    sceneKey: string
    caseCount: number
    eventCount: number
    userCount: number
    needsFollowupCount: number
  }>
  topPrompts: Array<{
    promptHash: string | null
    topic: string
    provider: string
    caseCount: number
    eventCount: number
    needsFollowupCount: number
  }>
  reachedLimitCases: FeedbackCaseListItem[]
}

type FeedbackDetail = {
  case: FeedbackCaseBase
  user: {
    id: string
    userNo: string
    email: string
    phone?: string | null
    name?: string | null
  }
  events: Array<{
    id: string
    eventNo: string
    eventType: string
    feedbackRound: number
    problemType?: string | null
    problemNote?: string | null
    imageUrlSnapshot?: string | null
    topicSnapshot: string
    promptSnapshot?: string | null
    provider?: string | null
    model?: string | null
    upstream?: string | null
    requestId?: string | null
    createdAt: string
  }>
  generations: Array<{
    id: string
    generationNo: string
    topic: string
    imageUrl?: string | null
    status: string
    cost: number
    billingMode?: string
    regenerationIndex?: number
    errorMessage?: string | null
    createdAt: string
  }>
  ledger: Array<{
    id: string
    changeType: string
    direction: string
    credits: number
    balanceBefore: number
    balanceAfter: number
    remark?: string | null
    createdAt: string
  }>
}

function statusLabel(status: string) {
  if (status === "auto_regenerating") return "可自动补生成"
  if (status === "waiting_generation") return "补生成中"
  if (status === "needs_followup") return "待跟进"
  if (status === "resolved") return "已解决"
  if (status === "closed") return "已关闭"
  return status
}

function problemTypeLabel(value?: string | null) {
  if (value === "label_error") return "文字标注错误"
  if (value === "spelling_error") return "英文拼写错误"
  if (value === "translation_error") return "中文解释错误"
  if (value === "scene_mismatch") return "画面不符合场景"
  if (value === "layout_issue") return "排版遮挡"
  if (value === "other") return "其他"
  return "-"
}

function StatBox({
  label,
  value,
}: {
  label: string
  value: string | number
}) {
  return (
    <div className="rounded-[8px] border border-border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  )
}

export function SuperadminGenerationFeedbacks() {
  const [checkingSession, setCheckingSession] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [items, setItems] = useState<FeedbackCaseListItem[]>([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [stats, setStats] = useState<FeedbackStats | null>(null)
  const [detail, setDetail] = useState<FeedbackDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("all")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [problemType, setProblemType] = useState("all")
  const [reachedLimit, setReachedLimit] = useState(false)
  const [adminNote, setAdminNote] = useState("")

  async function loadData(
    nextPage = page,
    overrides?: Partial<{
      status: string
      email: string
      phone: string
      problemType: string
      reachedLimit: boolean
    }>,
  ) {
    setLoading(true)
    setError(null)
    try {
      const nextStatus = overrides?.status ?? status
      const nextEmail = overrides?.email ?? email
      const nextPhone = overrides?.phone ?? phone
      const nextProblemType = overrides?.problemType ?? problemType
      const nextReachedLimit = overrides?.reachedLimit ?? reachedLimit
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      if (nextStatus !== "all") params.set("status", nextStatus)
      if (nextEmail.trim()) params.set("email", nextEmail.trim())
      if (nextPhone.trim()) params.set("phone", nextPhone.trim())
      if (nextProblemType !== "all") params.set("problemType", nextProblemType)
      if (nextReachedLimit) params.set("reachedLimit", "1")

      const [listData, statsData] = await Promise.all([
        apiFetch<{
          items: FeedbackCaseListItem[]
          pagination: PaginationMeta
        }>(
          `/api/admin-superadmin/generation-feedback-cases?${params.toString()}`,
        ),
        apiFetch<{ stats: FeedbackStats }>(
          "/api/admin-superadmin/generation-feedback-stats",
        ),
      ])
      if (
        listData.items.length === 0 &&
        nextPage > 1 &&
        listData.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadData(previousPage, overrides)
        return
      }
      setItems(listData.items)
      setPagination(listData.pagination)
      setStats(statsData.stats)
      setPage(nextPage)
      setAuthenticated(true)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false)
        return
      }
      setError(err instanceof Error ? err.message : "质量反馈数据加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const session = await apiFetch<{ authenticated: boolean }>(
          "/api/admin-superadmin/session",
        )
        setAuthenticated(session.authenticated)
        if (session.authenticated) {
          await loadData(1)
        }
      } catch {
        setAuthenticated(false)
      } finally {
        setCheckingSession(false)
      }
    })()
  }, [])

  async function handleLogin(password: string) {
    setLoginError(null)
    try {
      await apiFetch("/api/admin-superadmin/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      })
      setAuthenticated(true)
      setPage(1)
      await loadData(1)
      return true
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "口令错误")
      return false
    }
  }

  async function openDetail(caseNo: string) {
    setDetailLoading(true)
    setError(null)
    try {
      const data = await apiFetch<{ detail: FeedbackDetail }>(
        `/api/admin-superadmin/generation-feedback-cases/${caseNo}`,
      )
      setDetail(data.detail)
      setAdminNote(data.detail.case.followupNote ?? "")
    } catch (err) {
      setError(err instanceof Error ? err.message : "反馈详情加载失败")
    } finally {
      setDetailLoading(false)
    }
  }

  async function updateCase(action: "resolved" | "closed" | "note") {
    if (!detail) return
    setError(null)
    try {
      await apiFetch(
        `/api/admin-superadmin/generation-feedback-cases/${detail.case.caseNo}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            note: adminNote,
          }),
        },
      )
      await Promise.all([loadData(page), openDetail(detail.case.caseNo)])
    } catch (err) {
      setError(err instanceof Error ? err.message : "反馈记录更新失败")
    }
  }

  if (checkingSession) {
    return (
      <main className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </main>
    )
  }

  if (!authenticated) {
    return <SuperadminLogin error={loginError} onSubmit={handleLogin} />
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 md:flex-row md:items-center md:justify-between">
          <div>
            <a
              href="/admin-superadmin"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              返回总后台
            </a>
            <h1 className="mt-2 text-2xl font-semibold tracking-normal">
              图片质量反馈
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              查看用户反馈、免费补生成、达上限待跟进场景和 prompt 快照。
            </p>
          </div>
          <Button disabled={loading} variant="outline" onClick={() => void loadData()}>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            刷新
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {stats ? (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatBox label="反馈 case" value={stats.summary.totalCases} />
            <StatBox label="待跟进" value={stats.summary.needsFollowup} />
            <StatBox label="已退 credits" value={stats.summary.refundedCredits} />
            <StatBox label="今日反馈" value={stats.summary.todayReports} />
          </section>
        ) : null}

        {stats ? (
          <section className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-[8px] border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">高反馈用户</h2>
              <div className="mt-3 space-y-2 text-sm">
                {stats.topUsers.map((item) => (
                  <div key={item.userId} className="flex justify-between gap-3">
                    <span className="truncate">{item.email}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {item.eventCount} 次
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[8px] border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">高问题场景</h2>
              <div className="mt-3 space-y-2 text-sm">
                {stats.topScenes.map((item) => (
                  <div key={item.sceneKey} className="flex justify-between gap-3">
                    <span className="truncate">{item.normalizedTopic}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {item.eventCount} 次
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[8px] border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">高问题 Prompt</h2>
              <div className="mt-3 space-y-2 text-sm">
                {stats.topPrompts.map((item) => (
                  <div key={item.promptHash ?? item.topic} className="flex justify-between gap-3">
                    <span className="truncate">{item.topic}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {item.eventCount} 次
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        <section className="rounded-[8px] border border-border bg-card p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold">反馈列表</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                按状态、账号和问题类型筛选。
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <Select
                value={status}
                onValueChange={(nextStatus) => {
                  setStatus(nextStatus)
                  setPage(1)
                  void loadData(1, { status: nextStatus })
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="auto_regenerating">可自动补生成</SelectItem>
                  <SelectItem value="waiting_generation">补生成中</SelectItem>
                  <SelectItem value="needs_followup">待跟进</SelectItem>
                  <SelectItem value="resolved">已解决</SelectItem>
                  <SelectItem value="closed">已关闭</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={problemType}
                onValueChange={(nextProblemType) => {
                  setProblemType(nextProblemType)
                  setPage(1)
                  void loadData(1, { problemType: nextProblemType })
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="问题类型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部问题</SelectItem>
                  <SelectItem value="label_error">文字标注错误</SelectItem>
                  <SelectItem value="spelling_error">英文拼写错误</SelectItem>
                  <SelectItem value="translation_error">中文解释错误</SelectItem>
                  <SelectItem value="scene_mismatch">画面不符合场景</SelectItem>
                  <SelectItem value="layout_issue">排版遮挡</SelectItem>
                  <SelectItem value="other">其他</SelectItem>
                </SelectContent>
              </Select>
              <Input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="邮箱"
              />
              <Input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="手机号"
              />
              <Button
                disabled={loading}
                onClick={() => {
                  setPage(1)
                  void loadData(1)
                }}
              >
                <Search className="h-4 w-4" />
                查询
              </Button>
              <Button
                type="button"
                variant={reachedLimit ? "default" : "outline"}
                onClick={() => {
                  const nextReachedLimit = !reachedLimit
                  setReachedLimit(nextReachedLimit)
                  setPage(1)
                  void loadData(1, { reachedLimit: nextReachedLimit })
                }}
              >
                5 次上限
              </Button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>状态</TableHead>
                  <TableHead>用户</TableHead>
                  <TableHead>场景</TableHead>
                  <TableHead>问题</TableHead>
                  <TableHead className="text-right">次数</TableHead>
                  <TableHead className="text-right">退回</TableHead>
                  <TableHead>最后反馈</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      暂无反馈记录
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow key={item.caseNo}>
                      <TableCell>{statusLabel(item.status)}</TableCell>
                      <TableCell>
                        <div className="font-medium">{item.user.email}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.user.phone || "-"}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[18rem]">
                        <div className="truncate font-medium">{item.topic}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {item.provider} · {item.style}
                        </div>
                      </TableCell>
                      <TableCell>
                        {problemTypeLabel(item.latestEvent?.problemType)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.autoRegenerationSuccessCount}/{item.maxAutoRegenerations}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.refundedCredits}
                      </TableCell>
                      <TableCell>
                        {item.lastReportedAt ? formatDateTime(item.lastReportedAt) : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void openDetail(item.caseNo)}
                        >
                          查看
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {pagination ? (
            <PaginationControls
              pagination={pagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setPage(nextPage)
                void loadData(nextPage)
              }}
            />
          ) : null}
        </section>

        {detail ? (
          <section className="rounded-[8px] border border-border bg-card p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <h2 className="text-lg font-semibold">反馈详情</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {detail.case.caseNo} · {statusLabel(detail.case.status)}
                </p>
              </div>
              {detailLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              ) : null}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="space-y-2 text-sm">
                <h3 className="font-medium">基础信息</h3>
                <div>用户：{detail.user.email}</div>
                <div>手机：{detail.user.phone || "-"}</div>
                <div>场景：{detail.case.topic}</div>
                <div>退回：{detail.case.refundedCredits} credits</div>
                <div>
                  通知：{detail.case.notifyChannel || "-"} /{" "}
                  {detail.case.notifyStatus || "-"}
                </div>
              </div>
              <div className="space-y-2 text-sm lg:col-span-2">
                <h3 className="font-medium">后台处理</h3>
                <Textarea
                  value={adminNote}
                  onChange={(event) => setAdminNote(event.target.value)}
                  placeholder="后台备注"
                  rows={3}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void updateCase("note")}
                  >
                    保存备注
                  </Button>
                  <Button size="sm" onClick={() => void updateCase("resolved")}>
                    <CheckCircle2 className="h-4 w-4" />
                    标记已解决
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void updateCase("closed")}
                  >
                    <XCircle className="h-4 w-4" />
                    关闭
                  </Button>
                </div>
              </div>
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-medium">图片时间线</h3>
                <div className="space-y-2">
                  {detail.generations.map((generation) => (
                    <div
                      key={generation.id}
                      className="rounded-[8px] border border-border bg-background p-3 text-sm"
                    >
                      <div className="flex justify-between gap-3">
                        <span className="font-medium">
                          #{generation.regenerationIndex ?? 0} ·{" "}
                          {generation.status}
                        </span>
                        <span className="text-muted-foreground">
                          {formatDateTime(generation.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {generation.generationNo} · {generation.billingMode}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-medium">反馈事件</h3>
                <div className="space-y-2">
                  {detail.events.map((event) => (
                    <div
                      key={event.id}
                      className="rounded-[8px] border border-border bg-background p-3 text-sm"
                    >
                      <div className="flex justify-between gap-3">
                        <span className="font-medium">
                          {event.eventType} · {problemTypeLabel(event.problemType)}
                        </span>
                        <span className="text-muted-foreground">
                          {formatDateTime(event.createdAt)}
                        </span>
                      </div>
                      {event.problemNote ? (
                        <p className="mt-2 text-muted-foreground">
                          {event.problemNote}
                        </p>
                      ) : null}
                      {event.promptSnapshot ? (
                        <pre className="mt-2 max-h-48 overflow-auto rounded-[8px] bg-secondary p-3 text-xs whitespace-pre-wrap">
                          {event.promptSnapshot}
                        </pre>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  )
}
