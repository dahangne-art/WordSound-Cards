"use client"

import type { OpenFlipbookJob, OpenFlipbookSession } from "@/types/openflipbook"

type OpenFlipbookJobStatusProps = {
  session: OpenFlipbookSession | null
}

function statusText(job: OpenFlipbookJob) {
  if (job.status === "queued") return "排队"
  if (job.status === "running") return "运行中"
  if (job.status === "ready") return "完成"
  if (job.status === "failed") return "失败"
  return "跳过"
}

export function OpenFlipbookJobStatus({ session }: OpenFlipbookJobStatusProps) {
  if (!session) return null
  const jobs = Object.values(session.jobs).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )
  if (!jobs.length) return null

  return (
    <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">Workflow Jobs</p>
        <span>{jobs.length} 个任务</span>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {jobs.slice(0, 6).map((job) => (
          <div key={job.id} className="rounded-md bg-secondary px-3 py-2">
            <p className="font-medium text-foreground">{job.type}</p>
            <p className="mt-1">{statusText(job)}</p>
            {job.error ? (
              <p className="mt-1 line-clamp-2 text-destructive">{job.error.message}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}
