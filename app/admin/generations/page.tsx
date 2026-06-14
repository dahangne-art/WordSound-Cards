"use client"

import { useEffect, useState } from "react"
import Image from "next/image"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime, formatGenerationCharge } from "@/lib/format"
import { getImageProviderLabel } from "@/lib/packages"
import { normalizeGenerationType } from "@/types/generator"
import type {
  GenerateImageAttempt,
  GenerationBatchItemPayload,
  GenerationBatchPayload,
  GenerationInteractiveMapPayload,
} from "@/types/generator"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20

type AdminGeneration = {
  id: string
  generationNo: string
  userId: string
  email?: string
  batchIndex?: number | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number
  variantTotalCostCredits?: number | null
  generationType?: string | null
  promptSnapshot?: string | null
  topic: string
  style: string
  provider?: string
  upstream?: string
  model?: string
  attempts?: GenerateImageAttempt[]
  imageUrl: string | null
  interactiveMap?: GenerationInteractiveMapPayload | null
  cost: number
  status: string
  errorMessage?: string | null
  createdAt: string
}

type AdminBatch = Omit<GenerationBatchPayload, "id" | "items"> & {
  id: string
  userId: string
  email?: string
  items: Array<
    GenerationBatchItemPayload & {
      id: string
      upstream?: string
      model?: string
      attempts?: GenerateImageAttempt[]
    }
  >
}

type AdminView = "records" | "batches"
type AdminGenerationTypeFilter = "all" | "image" | "vocab_card"

function getGenerationTypeLabel(type?: string | null) {
  return normalizeGenerationType(type) === "image" ? "通用图片" : "单词卡"
}

function getBatchStatusLabel(status: string) {
  if (status === "success") return "已完成"
  if (status === "partial_success") return "部分完成"
  if (status === "failed") return "失败"
  if (status === "processing") return "生成中"
  if (status === "queued") return "排队中"
  return status
}

function getUpstreamLabel(upstream?: string | null) {
  if (upstream === "local_openai") return "本地配置模型"
  if (upstream === "pytn_primary") return "Pytn 主线路"
  if (upstream === "pytn_fallback") return "Pytn 备用线路"
  if (upstream === "flxapi") return "FLX API"
  if (upstream === "openai_1024") return "1024Token"
  if (upstream === "ithnik_openai_legacy") return "ITHNIK GPT 旧 token"
  if (upstream === "ithnik_openai") return "ITHNIK GPT 专用 token"
  if (upstream === "ithnik_nanobanana_legacy") return "ITHNIK Nano 旧 token"
  if (upstream === "ithnik_gemini") return "ITHNIK Gemini 旧 token"
  if (upstream === "ithnik_nanobanana") return "ITHNIK Nano 专用 token"
  if (upstream === "justicewonderful") return "免费兜底"
  return upstream || "-"
}

function getAttemptSummary(input: {
  upstream?: string | null
  model?: string | null
  attempts?: GenerateImageAttempt[]
  provider?: string | null
}) {
  const success = input.attempts?.find((attempt) => attempt.ok)
  const fallback = input.attempts?.[input.attempts.length - 1]
  const attempt = success ?? fallback

  if (attempt) {
    const status = attempt.ok ? "成功" : "失败"
    return `${getUpstreamLabel(attempt.upstream)} · ${attempt.model} · ${status}`
  }

  if (input.upstream || input.model) {
    return `${getUpstreamLabel(input.upstream)} · ${input.model ?? "-"}`
  }

  return input.provider || "-"
}

function AttemptList({ attempts }: { attempts?: GenerateImageAttempt[] }) {
  if (!attempts?.length) return null

  return (
    <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
      {attempts.map((attempt, index) => (
        <div key={`${attempt.upstream}-${index}`}>
          {index + 1}. {getUpstreamLabel(attempt.upstream)} · {attempt.model} ·{" "}
          {attempt.ok ? "成功" : `失败${attempt.status ? ` ${attempt.status}` : ""}`}
          {typeof attempt.durationMs === "number"
            ? ` · ${Math.round(attempt.durationMs / 1000)}s`
            : ""}
          {attempt.requestId ? ` · ${attempt.requestId}` : ""}
          {attempt.error && !attempt.ok ? ` · ${attempt.error}` : ""}
        </div>
      ))}
    </div>
  )
}

function InteractiveMapSummary({
  interactiveMap,
  generationType,
}: {
  interactiveMap?: GenerationInteractiveMapPayload | null
  generationType?: string | null
}) {
  if (normalizeGenerationType(generationType) === "image") {
    return <span className="text-xs text-muted-foreground">不适用</span>
  }
  if (!interactiveMap) {
    return <span className="text-xs text-muted-foreground">无</span>
  }

  const diagnostics = interactiveMap.diagnostics
  const qualityScore = diagnostics?.qualityScore
  return (
    <div className="space-y-0.5 text-xs">
      <div>
        {interactiveMap.status}
        {typeof qualityScore === "number" ? ` · ${qualityScore}分` : ""}
      </div>
      <div className="text-muted-foreground">
        匹配 {diagnostics?.matchedCount ?? interactiveMap.words.length} · 缺失{" "}
        {diagnostics?.missingCount ?? interactiveMap.missingWords.length} · 额外{" "}
        {diagnostics?.extraCount ?? interactiveMap.extraWords.length}
      </div>
      <div className="text-muted-foreground">
        气泡 {diagnostics?.bubbleMatchedCount ?? 0}/{diagnostics?.bubbleCount ?? 0}
        {diagnostics?.visionUsed ? " · vision" : ""}
      </div>
      {diagnostics?.qualityFlags?.length ? (
        <div className="text-muted-foreground">
          {diagnostics.qualityFlags.join(", ")}
        </div>
      ) : null}
    </div>
  )
}

export default function AdminGenerationsPage() {
  const [view, setView] = useState<AdminView>("records")
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState("")
  const [generationTypeFilter, setGenerationTypeFilter] =
    useState<AdminGenerationTypeFilter>("all")
  const [generationNo, setGenerationNo] = useState("")
  const [groupNo, setGroupNo] = useState("")
  const [batchNo, setBatchNo] = useState("")
  const [generations, setGenerations] = useState<AdminGeneration[]>([])
  const [batches, setBatches] = useState<AdminBatch[]>([])
  const [recordsPage, setRecordsPage] = useState(1)
  const [batchesPage, setBatchesPage] = useState(1)
  const [recordsPagination, setRecordsPagination] =
    useState<PaginationMeta | null>(null)
  const [batchesPagination, setBatchesPagination] =
    useState<PaginationMeta | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<AdminBatch | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [workerRunning, setWorkerRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [workerResult, setWorkerResult] = useState<string | null>(null)

  async function loadGenerations(nextPage = recordsPage) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set("page", String(nextPage))
      params.set("pageSize", String(PAGE_SIZE))
      if (email.trim()) params.set("email", email.trim())
      if (status.trim()) params.set("status", status.trim())
      if (generationTypeFilter !== "all") {
        params.set("generationType", generationTypeFilter)
      }
      if (generationNo.trim()) params.set("generationNo", generationNo.trim())
      if (groupNo.trim()) params.set("groupNo", groupNo.trim())
      const data = await apiFetch<{
        generations: AdminGeneration[]
        pagination: PaginationMeta
      }>(
        `/api/admin/generations${params.toString() ? `?${params.toString()}` : ""}`,
      )
      if (
        data.generations.length === 0 &&
        nextPage > 1 &&
        data.pagination.total > 0
      ) {
        const previousPage = nextPage - 1
        setRecordsPage(previousPage)
        await loadGenerations(previousPage)
        return
      }
      setGenerations(data.generations)
      setRecordsPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成记录加载失败")
    } finally {
      setLoading(false)
    }
  }

  async function loadBatches(nextPage = batchesPage) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set("page", String(nextPage))
      params.set("pageSize", String(PAGE_SIZE))
      if (email.trim()) params.set("email", email.trim())
      if (status.trim()) params.set("status", status.trim())
      if (generationTypeFilter !== "all") {
        params.set("generationType", generationTypeFilter)
      }
      if (batchNo.trim()) params.set("batchNo", batchNo.trim())
      const data = await apiFetch<{
        batches: AdminBatch[]
        pagination: PaginationMeta
      }>(
        `/api/admin/generation-batches${params.toString() ? `?${params.toString()}` : ""}`,
      )
      if (data.batches.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setBatchesPage(previousPage)
        await loadBatches(previousPage)
        return
      }
      setBatches(data.batches)
      setBatchesPagination(data.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "批次加载失败")
    } finally {
      setLoading(false)
    }
  }

  async function loadCurrentView() {
    if (view === "records") {
      await loadGenerations(recordsPage)
      return
    }
    await loadBatches(batchesPage)
  }

  async function openBatchDetail(nextBatchNo: string) {
    try {
      const data = await apiFetch<{ batch: AdminBatch }>(
        `/api/admin/generation-batches/${nextBatchNo}`,
      )
      setSelectedBatch(data.batch)
      setDetailOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "批次详情加载失败")
    }
  }

  async function runBatchWorker() {
    setWorkerRunning(true)
    setWorkerResult(null)
    setError(null)
    try {
      const data = await apiFetch<{
        result: {
          batchesChecked: number
          batchesProcessed: number
          exportsChecked: number
          exportsProcessed: number
          exportsExpired: number
          errors: string[]
        }
      }>("/api/admin/generation-batches/recover", {
        method: "POST",
      })
      setWorkerResult(
        `检查批次 ${data.result.batchesChecked} 个，处理 ${data.result.batchesProcessed} 个；检查导出 ${data.result.exportsChecked} 个，处理 ${data.result.exportsProcessed} 个，过期 ${data.result.exportsExpired} 个。`,
      )
      if (view === "batches") {
        await loadBatches(batchesPage)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "后台恢复失败")
    } finally {
      setWorkerRunning(false)
    }
  }

  useEffect(() => {
    void loadCurrentView()
  }, [view])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            生成记录
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            查看用户生成内容、批次进度、状态和失败原因。
          </p>
        </div>
        <Tabs value={view} onValueChange={(value) => setView(value as AdminView)}>
          <TabsList>
            <TabsTrigger value="records">单张记录</TabsTrigger>
            <TabsTrigger value="batches">批次排查</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-3 md:grid-cols-5">
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="用户邮箱"
        />
        <Input
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="状态，如 success"
        />
        <select
          value={generationTypeFilter}
          onChange={(event) =>
            setGenerationTypeFilter(event.target.value as AdminGenerationTypeFilter)
          }
          className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs"
        >
          <option value="all">全部类型</option>
          <option value="image">通用图片</option>
          <option value="vocab_card">单词卡</option>
        </select>
        {view === "records" ? (
          <>
            <Input
              value={generationNo}
              onChange={(e) => setGenerationNo(e.target.value)}
              placeholder="生成编号"
            />
            <Input
              value={groupNo}
              onChange={(e) => setGroupNo(e.target.value)}
              placeholder="多候选组号"
            />
          </>
        ) : null}
        {view === "batches" ? (
          <Input
            value={batchNo}
            onChange={(e) => setBatchNo(e.target.value)}
            placeholder="批次号"
          />
        ) : null}
        <Button
          onClick={() => {
            if (view === "records") {
              setRecordsPage(1)
              void loadGenerations(1)
              return
            }
            setBatchesPage(1)
            void loadBatches(1)
          }}
        >
          筛选
        </Button>
      </div>

      {view === "batches" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void runBatchWorker()}
            disabled={workerRunning}
          >
            {workerRunning ? "恢复中" : "运行批次恢复"}
          </Button>
          {workerResult ? (
            <span className="text-xs text-muted-foreground">{workerResult}</span>
          ) : null}
        </div>
      ) : null}

      {loading ? <div className="text-sm text-muted-foreground">正在加载生成记录…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      {view === "records" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>预览</TableHead>
                <TableHead>用户</TableHead>
                <TableHead>主题</TableHead>
                <TableHead>候选组</TableHead>
                <TableHead>类型 / 风格</TableHead>
                <TableHead>线路</TableHead>
                <TableHead>热区诊断</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>消耗</TableHead>
                <TableHead>时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {generations.map((record) => (
                <TableRow key={record.id}>
                  <TableCell>
                    <div className="relative h-12 w-16 overflow-hidden rounded-md border border-border bg-secondary">
                      {record.imageUrl ? (
                        <Image
                          src={record.imageUrl}
                          alt={record.topic}
                          fill
                          unoptimized
                          className="object-contain"
                          sizes="64px"
                        />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>{record.email || record.userId}</TableCell>
                  <TableCell>
                    <div className="font-medium">{record.topic}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {record.errorMessage || "-"}
                    </div>
                    {record.promptSnapshot && record.promptSnapshot !== record.topic ? (
                      <div className="mt-1 line-clamp-2 max-w-sm text-xs leading-5 text-muted-foreground">
                        Prompt：{record.promptSnapshot}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="text-xs">
                      {record.variantGroupNo || "-"}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {record.variantCount && record.variantCount > 1
                        ? `${normalizeGenerationType(record.generationType) === "image" ? "提示词" : "主题"} ${record.batchIndex ?? "-"} · 候选 ${
                            record.variantIndex ?? "-"
                          } / ${record.variantCount} · 组总 ${
                            record.variantTotalCostCredits ?? "-"
                          } credits`
                        : "1x 单张"}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      单张 {formatGenerationCharge(record.cost, record.status)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div>{getGenerationTypeLabel(record.generationType)}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {record.style}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-xs">
                      {getAttemptSummary(record)}
                    </div>
                    <AttemptList attempts={record.attempts} />
                  </TableCell>
                  <TableCell>
                    <InteractiveMapSummary
                      interactiveMap={record.interactiveMap}
                      generationType={record.generationType}
                    />
                  </TableCell>
                  <TableCell>{record.status}</TableCell>
                  <TableCell className="tabular-nums">
                    {formatGenerationCharge(record.cost, record.status)}
                  </TableCell>
                  <TableCell>{formatDateTime(record.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {recordsPagination ? (
            <PaginationControls
              pagination={recordsPagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setRecordsPage(nextPage)
                void loadGenerations(nextPage)
              }}
            />
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>批次</TableHead>
                <TableHead>用户</TableHead>
                <TableHead>状态</TableHead>
                <TableHead className="text-right">规模</TableHead>
                <TableHead className="text-right">可用 / 成功</TableHead>
                <TableHead className="text-right">失败 / 处理中</TableHead>
                <TableHead>导出</TableHead>
                <TableHead>时间</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((batch) => {
                const topicCount =
                  batch.topicCount ?? batch.topicGroups?.length ?? batch.totalCount
                const variantCount =
                  batch.variantCount ?? batch.topicGroups?.[0]?.variantCount ?? 1
                const totalVariantCount =
                  batch.totalVariantCount ?? batch.totalCount
                const availableTopicCount =
                  batch.availableTopicCount ??
                  batch.topicGroups?.filter((group) => group.successCount > 0).length ??
                  batch.successCount
                const activeCount = batch.queuedCount + batch.processingCount

                return (
                  <TableRow key={batch.id}>
                    <TableCell>
                      <div className="font-medium">{batch.batchNo}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {batch.title} · {getImageProviderLabel(batch.provider)}
                      </div>
                    </TableCell>
                    <TableCell>{batch.email || batch.userId}</TableCell>
                    <TableCell>{getBatchStatusLabel(batch.status)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div>
                        {topicCount}{" "}
                        {normalizeGenerationType(batch.generationType) === "image"
                          ? "提示词"
                          : "主题"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        每{normalizeGenerationType(batch.generationType) === "image"
                          ? "提示词"
                          : "主题"}{" "}
                        {variantCount}x · 共 {totalVariantCount} 张
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div>
                        {availableTopicCount}/{topicCount}{" "}
                        {normalizeGenerationType(batch.generationType) === "image"
                          ? "提示词"
                          : "主题"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        成功 {batch.successCount} 张
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div>失败 {batch.failedCount} 张</div>
                      <div className="text-xs text-muted-foreground">
                        处理中 {activeCount} 张
                      </div>
                    </TableCell>
                    <TableCell>
                      {batch.latestExport
                        ? `${batch.latestExport.mode ?? "selected"} · ${
                            batch.latestExport.status
                          } · ${batch.latestExport.itemCount}`
                        : "-"}
                    </TableCell>
                    <TableCell>{formatDateTime(batch.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openBatchDetail(batch.batchNo)}
                      >
                        详情
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {batchesPagination ? (
            <PaginationControls
              pagination={batchesPagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setBatchesPage(nextPage)
                void loadBatches(nextPage)
              }}
            />
          ) : null}
        </div>
      )}

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>批次详情</DialogTitle>
          </DialogHeader>
          {selectedBatch ? (
            <div className="space-y-4">
              <div className="grid gap-3 text-sm md:grid-cols-6">
                <div>
                  <div className="text-xs text-muted-foreground">批次号</div>
                  <div className="font-medium">{selectedBatch.batchNo}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">用户</div>
                  <div className="font-medium">
                    {selectedBatch.email || selectedBatch.userId}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">状态</div>
                  <div className="font-medium">
                    {getBatchStatusLabel(selectedBatch.status)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">进度</div>
                  <div className="font-medium">
                    {selectedBatch.successCount + selectedBatch.failedCount}/
                    {selectedBatch.totalCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">规模</div>
                  <div className="font-medium">
                    {selectedBatch.topicCount ?? selectedBatch.topicGroups?.length ?? selectedBatch.totalCount}{" "}
                    {normalizeGenerationType(selectedBatch.generationType) === "image"
                      ? "提示词"
                      : "主题"} · 每{normalizeGenerationType(selectedBatch.generationType) === "image"
                      ? "提示词"
                      : "主题"}{" "}
                    {selectedBatch.variantCount ?? selectedBatch.topicGroups?.[0]?.variantCount ?? 1}x
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">
                    可用{normalizeGenerationType(selectedBatch.generationType) === "image"
                      ? "提示词"
                      : "主题"}
                  </div>
                  <div className="font-medium">
                    {selectedBatch.availableTopicCount ??
                      selectedBatch.topicGroups?.filter((group) => group.successCount > 0).length ??
                      selectedBatch.successCount}
                    /
                    {selectedBatch.topicCount ?? selectedBatch.topicGroups?.length ?? selectedBatch.totalCount}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {normalizeGenerationType(selectedBatch.generationType) === "image"
                          ? "提示词 / 候选"
                          : "主题 / 候选"}
                      </TableHead>
                      <TableHead>预览</TableHead>
                      <TableHead>
                        {normalizeGenerationType(selectedBatch.generationType) === "image"
                          ? "提示词"
                          : "主题"}
                      </TableHead>
                      <TableHead>风格</TableHead>
                      <TableHead>线路</TableHead>
                      <TableHead>热区诊断</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>失败原因</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedBatch.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="tabular-nums">
                          <div>{String(item.batchIndex).padStart(2, "0")}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.variantCount && item.variantCount > 1
                              ? `${item.variantIndex ?? "-"} / ${item.variantCount}`
                              : "1x"}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="relative h-12 w-16 overflow-hidden rounded-md border border-border bg-secondary">
                            {item.imageUrl ? (
                              <Image
                                src={item.imageUrl}
                                alt={item.topic}
                                fill
                                unoptimized
                                className="object-contain"
                                sizes="64px"
                              />
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs break-words">
                          {item.topic}
                          {item.variantGroupNo ? (
                            <div className="mt-0.5 break-all text-xs text-muted-foreground">
                              {item.variantGroupNo}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>{item.style}</TableCell>
                        <TableCell>
                          <div className="text-xs">
                            {getAttemptSummary(item)}
                          </div>
                          <AttemptList attempts={item.attempts} />
                        </TableCell>
                        <TableCell>
                          <InteractiveMapSummary
                            interactiveMap={item.interactiveMap}
                            generationType={item.generationType}
                          />
                        </TableCell>
                        <TableCell>{item.status}</TableCell>
                        <TableCell className="max-w-xs break-words text-xs text-muted-foreground">
                          {item.errorMessage || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
