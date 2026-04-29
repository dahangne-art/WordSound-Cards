"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Download, ListFilter, RotateCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { BatchGenerationCard } from "@/components/generation/batch-generation-card"
import { BatchTopicVariantCard } from "@/components/generation/batch-topic-variant-card"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import {
  getCompletedGenerationBatchItems,
  getGenerationBatchProgress,
} from "@/lib/generation-batch-progress"
import type {
  GenerationBatchItemPayload,
  GenerationBatchPayload,
  GenerationBatchRetryMode,
  GenerationBatchTopicGroupPayload,
} from "@/types/generator"
import type { QrDownloadUsage } from "@/types/user"

type BatchFilter = "all" | "available" | "unavailable" | "failed"

function filterItems(items: GenerationBatchItemPayload[], filter: BatchFilter) {
  if (filter === "available") {
    return items.filter((item) => item.status === "success")
  }
  if (filter === "unavailable" || filter === "failed") {
    return items.filter((item) => item.status === "failed")
  }
  return items
}

function filterGroups(
  groups: GenerationBatchTopicGroupPayload[],
  filter: BatchFilter,
) {
  if (filter === "available") {
    return groups.filter((group) => group.successCount > 0)
  }
  if (filter === "unavailable") {
    return groups.filter(
      (group) => group.items.length > 0 && group.failedCount === group.items.length,
    )
  }
  if (filter === "failed") {
    return groups.filter((group) => group.failedCount > 0)
  }
  return groups
}

export function BatchResultPanel({
  batch,
  watermarkVersion,
  downloading,
  retrying,
  exporting,
  qrDownloadUsage,
  inviteCode,
  onDownloadAll,
  onQrDownloaded,
  onRetryFailed,
  onExportZip,
  onExportAllSuccessZip,
  onSelectTopicVariant,
  onQualityFeedback,
}: {
  batch: GenerationBatchPayload
  watermarkVersion?: number | null
  downloading?: boolean
  retrying?: boolean
  exporting?: boolean
  qrDownloadUsage?: QrDownloadUsage | null
  inviteCode?: string | null
  onDownloadAll: () => void
  onQrDownloaded?: () => void | Promise<unknown>
  onRetryFailed?: (mode?: GenerationBatchRetryMode) => void | Promise<unknown>
  onExportZip?: () => void | Promise<unknown>
  onExportAllSuccessZip?: () => void | Promise<unknown>
  onSelectTopicVariant?: (input: {
    batchIndex: number
    generationNo: string
  }) => void | Promise<unknown>
  onQualityFeedback?: (generationNo: string) => void
}) {
  const [filter, setFilter] = useState<BatchFilter>("all")
  const [showDownloadList, setShowDownloadList] = useState(false)
  const completedItems = useMemo(
    () => getCompletedGenerationBatchItems(batch),
    [batch],
  )
  const topicGroups = batch.topicGroups ?? []
  const hasTopicGroups = topicGroups.length > 0
  const visibleGroups = filterGroups(topicGroups, filter)
  const visibleItems = filterItems(batch.items, filter)
  const progress = useMemo(() => getGenerationBatchProgress(batch), [batch])
  const retryDisabled = retrying || progress.failedCount <= 0 || !onRetryFailed
  const availableTopicCount =
    batch.availableTopicCount ??
    topicGroups.filter((group) => group.successCount > 0).length
  const unavailableTopicCount =
    batch.unavailableTopicCount ??
    topicGroups.filter(
      (group) => group.items.length > 0 && group.failedCount === group.items.length,
    ).length
  const topicCount = batch.topicCount ?? (topicGroups.length || batch.totalCount)
  const variantCount = batch.variantCount ?? topicGroups[0]?.variantCount ?? 1
  const selectedDownloadCount =
    topicGroups.filter((group) => group.successCount > 0).length || completedItems.length
  const selectedTopicCount = batch.selectedImageCount ?? selectedDownloadCount

  async function handleDownloadAll() {
    if (onExportZip) {
      await runOptionalAction(onExportZip)
      return
    }

    onDownloadAll()
    setShowDownloadList(true)
  }

  async function handleDownloadAllSuccess() {
    if (onExportAllSuccessZip) {
      await runOptionalAction(onExportAllSuccessZip)
      return
    }

    onDownloadAll()
    setShowDownloadList(true)
  }

  async function runOptionalAction(action?: () => void | Promise<unknown>) {
    try {
      await action?.()
    } catch (error) {
      console.error("[batch-result-panel] action failed:", error)
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-medium">{batch.title}</h2>
              <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                {progress.terminalProgress}/{progress.totalCount}
              </span>
            </div>
            <Progress value={progress.progressValue} className="mt-3" />
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>排队中 {progress.queuedCount}</span>
              <span>生成中 {progress.processingCount}</span>
              <span>已完成 {progress.successCount}</span>
              <span>失败 {progress.failedCount}</span>
              {hasTopicGroups ? (
                <>
                  <span>主题 {topicCount} 个</span>
                  <span>每主题 {variantCount}x</span>
                  <span>候选图 {progress.totalCount} 张</span>
                  <span>可用主题 {availableTopicCount}/{topicCount}</span>
                  <span>已选主题 {selectedTopicCount}</span>
                </>
              ) : null}
              <span>机构水印：{batch.watermarkEnabled ? "已添加" : "未添加"}</span>
              <span>预计消耗 {batch.totalCostCredits} credits</span>
              <span>已退回 {batch.refundedCredits} credits</span>
            </div>
          </div>

          <div className="grid w-full grid-cols-1 gap-2 md:w-auto md:grid-cols-none md:flex md:flex-wrap md:items-center md:justify-end">
            <Button
              size="sm"
              className="rounded-full md:rounded-md"
              onClick={() => void handleDownloadAll()}
              disabled={!selectedDownloadCount || downloading || exporting}
            >
              <Download className="h-4 w-4" />
              {exporting
                ? "打包中"
                : downloading
                  ? "正在下载"
                  : onExportZip
                    ? "下载已选图 ZIP"
                    : "下载全部完成项"}
            </Button>
            {hasTopicGroups ? (
              <Button
                variant="outline"
                size="sm"
                className="rounded-full md:rounded-md"
                onClick={() => void handleDownloadAllSuccess()}
                disabled={!completedItems.length || downloading || exporting}
              >
                <Download className="h-4 w-4" />
                下载全部候选 ZIP
              </Button>
            ) : null}
            {hasTopicGroups ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full md:rounded-md"
                  onClick={() =>
                    void runOptionalAction(() =>
                      onRetryFailed?.("retry_unavailable_topics"),
                    )
                  }
                  disabled={retrying || unavailableTopicCount <= 0 || !onRetryFailed}
                >
                  <RotateCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                  {retrying ? "提交重试中" : "重试无可用主题"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full md:rounded-md"
                  onClick={() =>
                    void runOptionalAction(() =>
                      onRetryFailed?.("retry_failed_variants"),
                    )
                  }
                  disabled={retryDisabled}
                >
                  <RotateCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                  {retrying ? "提交重试中" : "补齐失败候选"}
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="rounded-full md:rounded-md"
                onClick={() => void runOptionalAction(onRetryFailed)}
                disabled={retryDisabled}
              >
                <RotateCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                {retrying ? "提交重试中" : "重试失败项"}
              </Button>
            )}
            <Button variant="outline" size="sm" className="rounded-full md:rounded-md" asChild>
              <Link href="/dashboard/history">查看历史</Link>
            </Button>
          </div>
        </div>

        {progress.failedCount > 0 || completedItems.length > 0 ? (
          <div className="mt-3 text-xs text-muted-foreground">
            {hasTopicGroups ? (
              <>
                下载已选图 ZIP 将包含 {selectedDownloadCount} 个可用主题各 1 张；下载全部候选 ZIP 将包含{" "}
                {completedItems.length} 张成功候选图
                {progress.failedCount > 0
                  ? `，失败 ${progress.failedCount} 张不会下载`
                  : ""}
                。
              </>
            ) : (
              <>
                {onExportZip ? "将打包下载" : "将下载"} {completedItems.length} 张完成图片
                {progress.failedCount > 0
                  ? `，失败 ${progress.failedCount} 张不会下载`
                  : ""}
                。
              </>
            )}
          </div>
        ) : null}

        {retrying ? (
          <div className="mt-3 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            重试已提交，失败项正在切换到排队状态。
          </div>
        ) : null}

        {showDownloadList && completedItems.length > 0 ? (
          <div className="mt-3 rounded-lg border border-border bg-background p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium">
              <ListFilter className="h-3.5 w-3.5" />
              下载列表
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {completedItems.map((item) => (
                <a
                  key={item.generationNo}
                  href={getGenerationAssetUrl(
                    item.generationNo,
                    "download",
                    {
                      watermarkVersion,
                      watermarkEnabled: item.watermarkEnabled,
                    },
                  )}
                  className="truncate rounded-md border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  {String(item.batchIndex).padStart(2, "0")} ·{" "}
                  {item.title ?? item.topic}
                </a>
              ))}
            </div>
          </div>
        ) : null}

        {batch.latestExport ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
            <span>
              ZIP 导出：{batch.latestExport.status === "success"
                ? `已完成 ${batch.latestExport.itemCount} 张`
                : batch.latestExport.status === "processing"
                  ? "处理中"
                  : batch.latestExport.status === "expired"
                    ? "已过期"
                    : "失败"}
            </span>
            {batch.latestExport.status === "success" ? (
              <a
                href={`/api/generation-batches/${batch.batchNo}/exports/${batch.latestExport.exportNo}/asset`}
                className="font-medium text-foreground underline underline-offset-2"
              >
                下载 ZIP
              </a>
            ) : null}
            <Link
              href={`/dashboard/history/batches/${batch.batchNo}/exports/${batch.latestExport.exportNo}`}
              className="font-medium text-foreground underline underline-offset-2"
            >
              查看状态
            </Link>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "available", "unavailable", "failed"] as const).map((item) => (
          <Button
            key={item}
            type="button"
            variant={filter === item ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter(item)}
          >
            {item === "all"
              ? "全部"
              : item === "available"
                ? "可用主题"
                : item === "unavailable"
                  ? "无可用主题"
                  : "有失败候选"}
          </Button>
        ))}
      </div>

      {hasTopicGroups ? (
        visibleGroups.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleGroups.map((group) => (
              <BatchTopicVariantCard
                key={group.variantGroupNo}
                group={group}
                watermarkVersion={watermarkVersion}
                qrDownloadUsage={qrDownloadUsage}
                inviteCode={inviteCode}
                retrying={retrying}
                onSelect={onSelectTopicVariant}
                onQrDownloaded={onQrDownloaded}
                onQualityFeedback={onQualityFeedback}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center text-sm text-muted-foreground">
            当前筛选下没有主题
          </div>
        )
      ) : visibleItems.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <BatchGenerationCard
              key={item.generationNo}
              item={item}
              watermarkVersion={watermarkVersion}
              qrDownloadUsage={qrDownloadUsage}
              retrying={retrying}
              onRetryFailed={onRetryFailed}
              onQrDownloaded={onQrDownloaded}
              onQualityFeedback={onQualityFeedback}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center text-sm text-muted-foreground">
          当前筛选下没有任务
        </div>
      )}
    </section>
  )
}
