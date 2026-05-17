"use client"

import {
  CheckCircle2,
  Clock3,
  ImageIcon,
  Loader2,
  PauseCircle,
  Video,
  XCircle,
} from "lucide-react"

import type { LayerDemoJob, LayerDemoJobBillingStatus } from "@/types/layer-demo"

function jobTypeLabel(job: LayerDemoJob) {
  if (job.type === "root_image") return "首页图片"
  if (job.type === "root_hotspot_enhancement") return "首页精准描边"
  if (job.type === "root_prefetch") return "首页预生成调度"
  if (job.type === "detail_image") return "细节页"
  if (job.type === "transition_video") return "跳转视频"
  if (job.type === "loop_video") return "页面动效"
  if (job.type === "motion_plan") return "动效规划"
  if (job.type === "loop_tail_image") return "动效尾帧"
  if (job.type === "loop_track") return "动效追踪"
  if (job.type === "loop_quality") return "质量检查"
  if (job.type === "track_video") return "转场追踪"
  return job.type
}

function statusLabel(job: LayerDemoJob) {
  if (job.status === "queued") return "排队中"
  if (job.status === "running") return "生成中"
  if (job.status === "ready") return "已完成"
  if (job.status === "failed") return "失败"
  if (job.status === "skipped") return "已跳过"
  return "已暂停"
}

function billingLabel(status?: LayerDemoJobBillingStatus) {
  if (status === "charged") return "已扣费"
  if (status === "refunded") return "已退回"
  if (status === "failed_uncharged") return "未扣费"
  if (status === "ready_unpaid") return "待扣费"
  if (status === "pending") return "成功后扣"
  return null
}

function StatusIcon({ job }: { job: LayerDemoJob }) {
  if (job.status === "running") {
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0ea5e9]" />
  }
  if (job.status === "ready") {
    return <CheckCircle2 className="h-3.5 w-3.5 text-[#198754]" />
  }
  if (job.status === "failed") {
    return <XCircle className="h-3.5 w-3.5 text-destructive" />
  }
  if (job.status === "paused") {
    return <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
  }
  return <Clock3 className="h-3.5 w-3.5 text-[#7b8b96]" />
}

export function LayerDemoJobRow({ job }: { job: LayerDemoJob }) {
  const chargeable =
    job.type === "root_image" ||
    job.type === "detail_image" ||
    job.type === "loop_video" ||
    job.type === "transition_video"
  const billing = billingLabel(
    job.status === "failed" && !job.billing?.chargedAt
      ? "failed_uncharged"
      : job.billing?.status,
  )
  const Icon =
    job.type === "loop_video" ||
    job.type === "transition_video" ||
    job.type === "track_video"
      ? Video
      : ImageIcon

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl bg-[#f8fcff] px-3 py-2 text-xs">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-3.5 w-3.5 shrink-0 text-[#0ea5e9]" />
          <span className="shrink-0 font-medium text-[#0f172a]">
            {jobTypeLabel(job)}
          </span>
          <span className="min-w-0 truncate text-[#60717b]">
            {job.progress?.message ?? job.error?.message ?? job.id}
          </span>
        </div>
        {chargeable ? (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#7b8b96]">
            <span className="tabular-nums">
              {job.billing?.costCredits ?? 0} credits
            </span>
            {billing ? <span>{billing}</span> : null}
            {job.status === "failed" ? <span>失败未扣费</span> : null}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5 text-[#60717b]">
        <StatusIcon job={job} />
        <span>{statusLabel(job)}</span>
      </div>
    </div>
  )
}
