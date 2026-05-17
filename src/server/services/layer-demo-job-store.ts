import "server-only"

import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"

import { getLayerDemoSessionDir } from "@/src/server/services/layer-demo-session-service"
import { writeJsonAtomic } from "@/src/server/utils/atomic-json"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoEnhancementSummary,
  LayerDemoJob,
  LayerDemoJobProgressStage,
  LayerDemoJobStatus,
  LayerDemoJobType,
} from "@/types/layer-demo"

const JOBS_FILE = "layer-demo-jobs.json"
const ERROR_MESSAGE_MAX_LENGTH = 220

function jobsPath(sessionId: string) {
  return path.join(getLayerDemoSessionDir(sessionId), JOBS_FILE)
}

function trimErrorMessage(message: string) {
  return message.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, ERROR_MESSAGE_MAX_LENGTH)
}

async function writeLayerDemoJobs(
  sessionId: string,
  jobs: Record<string, LayerDemoJob>,
) {
  await writeJsonAtomic(jobsPath(sessionId), jobs)
}

export async function readLayerDemoJobs(sessionId: string) {
  try {
    return JSON.parse(await readFile(jobsPath(sessionId), "utf8")) as Record<
      string,
      LayerDemoJob
    >
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}
    if (error instanceof SyntaxError) {
      throw new Error("layer_demo_jobs_json_parse_failed")
    }
    throw error
  }
}

export async function createLayerDemoJob(input: {
  sessionId: string
  type: LayerDemoJobType
  status?: LayerDemoJobStatus
  blocking?: boolean
  retryable?: boolean
  retryOfJobId?: string
  attemptGroup?: string
  resultScope?: "root" | "detail" | "transition" | "loop" | "prefetch"
  targetNodeId?: string
  targetHotspotId?: string
  targetTransitionId?: string
  parentNodeId?: string
  dependsOn?: string[]
  retryCount?: number
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
  }
}) {
  const now = nowIso()
  const jobs = await readLayerDemoJobs(input.sessionId)
  const job: LayerDemoJob = {
    id: `ldj_${randomUUID()}`,
    sessionId: input.sessionId,
    type: input.type,
    status: input.status ?? "queued",
    ...(input.blocking !== undefined ? { blocking: input.blocking } : {}),
    ...(input.retryable !== undefined ? { retryable: input.retryable } : {}),
    ...(input.retryOfJobId ? { retryOfJobId: input.retryOfJobId } : {}),
    ...(input.attemptGroup ? { attemptGroup: input.attemptGroup } : {}),
    ...(input.resultScope ? { resultScope: input.resultScope } : {}),
    ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
    ...(input.targetHotspotId ? { targetHotspotId: input.targetHotspotId } : {}),
    ...(input.targetTransitionId
      ? { targetTransitionId: input.targetTransitionId }
      : {}),
    ...(input.parentNodeId ? { parentNodeId: input.parentNodeId } : {}),
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    ...(input.progress ? { progress: input.progress } : {}),
    retryCount: input.retryCount ?? 0,
    createdAt: now,
    updatedAt: now,
  }
  await writeLayerDemoJobs(input.sessionId, {
    ...jobs,
    [job.id]: job,
  })
  return job
}

export async function updateLayerDemoJob(input: {
  sessionId: string
  jobId: string
  patch: Partial<
    Pick<
      LayerDemoJob,
      | "blocking"
      | "retryable"
      | "retryOfJobId"
      | "attemptGroup"
      | "resultScope"
      | "status"
      | "targetNodeId"
      | "targetHotspotId"
      | "targetTransitionId"
      | "parentNodeId"
      | "dependsOn"
      | "progress"
      | "startedAt"
      | "finishedAt"
      | "error"
      | "retryCount"
      | "billing"
    >
  >
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = jobs[input.jobId]
  if (!existing) {
    throw new Error("Layer Demo job not found")
  }
  const job: LayerDemoJob = {
    ...existing,
    ...input.patch,
    updatedAt: nowIso(),
  }
  await writeLayerDemoJobs(input.sessionId, {
    ...jobs,
    [job.id]: job,
  })
  return job
}

export async function readLayerDemoJob(input: {
  sessionId: string
  jobId: string
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  return jobs[input.jobId] ?? null
}

export async function markLayerDemoJobRunning(input: {
  sessionId: string
  jobId: string
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
  }
}) {
  return updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "running",
      startedAt: nowIso(),
      ...(input.progress ? { progress: input.progress } : {}),
    },
  })
}

export async function markLayerDemoJobReady(input: {
  sessionId: string
  jobId: string
  targetNodeId?: string
  targetTransitionId?: string
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
  }
}) {
  return updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "ready",
      ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
      ...(input.targetTransitionId
        ? { targetTransitionId: input.targetTransitionId }
        : {}),
      ...(input.progress ? { progress: input.progress } : {}),
      finishedAt: nowIso(),
    },
  })
}

export async function markLayerDemoJobFailed(input: {
  sessionId: string
  jobId: string
  code: string
  message: string
}) {
  return updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "failed",
      finishedAt: nowIso(),
      error: {
        code: input.code,
        message: trimErrorMessage(input.message),
      },
    },
  })
}

export async function markLayerDemoJobSkipped(input: {
  sessionId: string
  jobId: string
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
  }
}) {
  return updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "skipped",
      ...(input.progress ? { progress: input.progress } : {}),
      finishedAt: nowIso(),
    },
  })
}

export async function markLayerDemoJobPaused(input: {
  sessionId: string
  jobId: string
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
  }
}) {
  return updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "paused",
      ...(input.progress ? { progress: input.progress } : {}),
    },
  })
}

function latestMessage(job: LayerDemoJob) {
  return job.progress?.message || job.error?.message || undefined
}

export function summarizeLayerDemoEnhancementJobs(
  jobs: Record<string, LayerDemoJob>,
): LayerDemoEnhancementSummary {
  const enhancementJobs = Object.values(jobs).filter(
    (job) =>
      job.type !== "root_image" &&
      job.type !== "detail_image",
  )
  const running = enhancementJobs.filter(
    (job) => job.status === "queued" || job.status === "running",
  ).length
  const failedRetryable = enhancementJobs.filter(
    (job) => job.status === "failed" && job.retryable !== false,
  ).length
  const paused = enhancementJobs.filter((job) => job.status === "paused").length
  const completed = enhancementJobs.filter(
    (job) =>
      job.status === "ready" ||
      job.status === "failed" ||
      job.status === "skipped",
  ).length
  const pending = enhancementJobs.length - completed
  const lastUpdated = enhancementJobs
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]

  return {
    running,
    failedRetryable,
    paused,
    completed,
    pending: Math.max(0, pending),
    ...(lastUpdated ? { lastMessage: latestMessage(lastUpdated) } : {}),
  }
}

export function listRetryableFailedJobs(jobs: Record<string, LayerDemoJob>) {
  return Object.values(jobs)
    .filter((job) => job.status === "failed" && job.retryable !== false)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
