import "server-only"

import {
  listRetryableFailedJobs,
  summarizeLayerDemoEnhancementJobs,
} from "@/src/server/services/layer-demo-job-store"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoFlipbookSession,
  LayerDemoJob,
  LayerDemoStatusSnapshot,
} from "@/types/layer-demo"

function hasRootReady(session: LayerDemoFlipbookSession) {
  const rootNode = session.nodes[session.rootNodeId]
  return Boolean(rootNode?.imageUrl && rootNode.hotspots.length > 0)
}

function canPrefetchRoot(session: LayerDemoFlipbookSession) {
  const rootNode = session.nodes[session.rootNodeId]
  return Boolean(
    rootNode?.imageUrl &&
      rootNode.hotspots.length > 0 &&
      session.generationSettings?.pregenerationDepth !== 1 &&
      rootNode.depth + 1 < session.maxDepth,
  )
}

function canGenerateRootLoop(session: LayerDemoFlipbookSession) {
  return session.generationSettings?.pageMotionMode !== "off"
}

function enhancementJobs(jobs: Record<string, LayerDemoJob>) {
  return Object.values(jobs).filter((job) => job.type !== "root_image")
}

export function deriveLayerDemoSessionState(input: {
  session: LayerDemoFlipbookSession
  jobs: Record<string, LayerDemoJob>
}) {
  const rootReady = hasRootReady(input.session)
  const enhancement = enhancementJobs(input.jobs)
  const activeEnhancement = enhancement.filter(
    (job) => job.status === "queued" || job.status === "running",
  )
  const pausedJobs = enhancement.filter((job) => job.status === "paused")
  const failedRetryableJobs = listRetryableFailedJobs(input.jobs).filter(
    (job) => job.type !== "root_image",
  )
  const enhancementSummary = summarizeLayerDemoEnhancementJobs(input.jobs)
  const latestFailedEnhancement = failedRetryableJobs
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const pendingJobs = Object.values(input.jobs)
    .filter((job) => job.status === "queued" || job.status === "running" || job.status === "paused")
    .reduce<Partial<Record<LayerDemoJob["type"], number>>>((acc, job) => {
      acc[job.type] = (acc[job.type] ?? 0) + 1
      return acc
    }, {})

  let openFlipbookStatus = input.session.openFlipbookStatus ?? "creating"
  if (!rootReady) {
    const rootJobs = Object.values(input.jobs).filter((job) => job.type === "root_image")
    const latestRootJob = rootJobs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    openFlipbookStatus = latestRootJob?.status === "failed" ? "failed" : "creating"
  } else if (pausedJobs.length > 0) {
    openFlipbookStatus = "paused"
  } else if (failedRetryableJobs.length > 0) {
    openFlipbookStatus = "partial_ready"
  } else if (activeEnhancement.length > 0) {
    openFlipbookStatus = "prefetching"
  } else if (enhancement.length > 0) {
    openFlipbookStatus = "ready"
  } else if (canPrefetchRoot(input.session) || canGenerateRootLoop(input.session)) {
    openFlipbookStatus = "root_ready"
  } else {
    openFlipbookStatus = "ready"
  }

  const statusSnapshot: LayerDemoStatusSnapshot = {
    retryableFailedJobs: failedRetryableJobs.length,
    pendingJobs,
    ...(input.session.statusSnapshot ?? {}),
    ...(rootReady
      ? {
          rootReadyAt:
            input.session.statusSnapshot?.rootReadyAt ??
            input.session.nodes[input.session.rootNodeId]?.createdAt ??
            nowIso(),
        }
      : {}),
    ...(openFlipbookStatus === "ready"
      ? {
          readyAt: input.session.statusSnapshot?.readyAt ?? nowIso(),
        }
      : {}),
    ...(openFlipbookStatus === "partial_ready" && latestFailedEnhancement
      ? {
          partialReadyReason: latestFailedEnhancement.error?.code ?? latestFailedEnhancement.type,
          failedJobType: latestFailedEnhancement.type,
          failedJobCode: latestFailedEnhancement.error?.code,
        }
      : {}),
    ...(enhancementSummary.lastMessage
      ? { lastProgressMessage: enhancementSummary.lastMessage }
      : {}),
  }

  return {
    session: {
      ...input.session,
      openFlipbookStatus,
      statusSnapshot,
    },
    enhancementSummary,
    retryableFailedJobs: failedRetryableJobs,
  }
}
