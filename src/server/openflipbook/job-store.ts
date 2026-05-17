import "server-only"

import { randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { getLayerDemoSessionDir } from "@/src/server/services/layer-demo-session-service"
import { openFlipbookPublicSessionDir } from "@/src/server/openflipbook/asset-paths"
import { nowIso } from "@/src/server/utils/time"
import type {
  OpenFlipbookJob,
  OpenFlipbookJobStatus,
  OpenFlipbookJobType,
} from "@/types/openflipbook"

const JOBS_FILE = "openflipbook-jobs.json"

function jobsPath(sessionId: string) {
  return path.join(getLayerDemoSessionDir(sessionId), JOBS_FILE)
}

async function writeJobs(sessionId: string, jobs: Record<string, OpenFlipbookJob>) {
  const filePath = jobsPath(sessionId)
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify(jobs, null, 2), "utf8")
  await mirrorOpenFlipbookJobs(sessionId, jobs).catch(() => undefined)
}

async function mirrorOpenFlipbookJobs(
  sessionId: string,
  jobs: Record<string, OpenFlipbookJob>,
) {
  const jobsDir = path.join(openFlipbookPublicSessionDir(sessionId), "jobs")
  await mkdir(jobsDir, { recursive: true })
  await writeFile(
    path.join(openFlipbookPublicSessionDir(sessionId), "jobs.json"),
    JSON.stringify(jobs, null, 2),
    "utf8",
  )
  await Promise.all(
    Object.values(jobs).map((job) =>
      writeFile(path.join(jobsDir, `${job.id}.json`), JSON.stringify(job, null, 2), "utf8"),
    ),
  )
}

export async function readOpenFlipbookJobs(sessionId: string) {
  try {
    return JSON.parse(await readFile(jobsPath(sessionId), "utf8")) as Record<
      string,
      OpenFlipbookJob
    >
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}
    throw error
  }
}

export async function createOpenFlipbookJob(input: {
  sessionId: string
  type: OpenFlipbookJobType
  status?: OpenFlipbookJobStatus
  targetNodeId?: string
  targetHotspotId?: string
  targetTransitionId?: string
  dependsOn?: string[]
}) {
  const now = nowIso()
  const jobs = await readOpenFlipbookJobs(input.sessionId)
  const job: OpenFlipbookJob = {
    id: `ofj_${randomUUID()}`,
    sessionId: input.sessionId,
    type: input.type,
    status: input.status ?? "queued",
    ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
    ...(input.targetHotspotId ? { targetHotspotId: input.targetHotspotId } : {}),
    ...(input.targetTransitionId
      ? { targetTransitionId: input.targetTransitionId }
      : {}),
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  }
  await writeJobs(input.sessionId, {
    ...jobs,
    [job.id]: job,
  })
  return job
}

export async function updateOpenFlipbookJob(input: {
  sessionId: string
  jobId: string
  patch: Partial<
    Pick<
      OpenFlipbookJob,
      | "status"
      | "targetNodeId"
      | "targetHotspotId"
      | "targetTransitionId"
      | "startedAt"
      | "finishedAt"
      | "error"
      | "retryCount"
    >
  >
}) {
  const jobs = await readOpenFlipbookJobs(input.sessionId)
  const existing = jobs[input.jobId]
  if (!existing) {
    throw new Error("OpenFlipbook job not found")
  }
  const job: OpenFlipbookJob = {
    ...existing,
    ...input.patch,
    updatedAt: nowIso(),
  }
  await writeJobs(input.sessionId, {
    ...jobs,
    [job.id]: job,
  })
  return job
}

export async function readOpenFlipbookJob(input: {
  sessionId: string
  jobId: string
}) {
  const jobs = await readOpenFlipbookJobs(input.sessionId)
  return jobs[input.jobId] ?? null
}

export async function markOpenFlipbookJobRunning(input: {
  sessionId: string
  jobId: string
}) {
  return updateOpenFlipbookJob({
    ...input,
    patch: {
      status: "running",
      startedAt: nowIso(),
    },
  })
}

export async function markOpenFlipbookJobReady(input: {
  sessionId: string
  jobId: string
  targetNodeId?: string
  targetTransitionId?: string
}) {
  return updateOpenFlipbookJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "ready",
      ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
      ...(input.targetTransitionId
        ? { targetTransitionId: input.targetTransitionId }
        : {}),
      finishedAt: nowIso(),
    },
  })
}

export async function markOpenFlipbookJobFailed(input: {
  sessionId: string
  jobId: string
  code: string
  message: string
}) {
  return updateOpenFlipbookJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "failed",
      finishedAt: nowIso(),
      error: {
        code: input.code,
        message: input.message.slice(0, 220),
      },
    },
  })
}
