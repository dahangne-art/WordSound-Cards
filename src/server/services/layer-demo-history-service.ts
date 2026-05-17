import "server-only"

import { and, count, desc, eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { layerDemoSessions } from "@/src/server/db/schema"
import {
  listRetryableFailedJobs,
  readLayerDemoJobs,
  summarizeLayerDemoEnhancementJobs,
} from "@/src/server/services/layer-demo-job-store"
import { deriveLayerDemoSessionState } from "@/src/server/services/layer-demo-status-service"
import { readLayerDemoSession } from "@/src/server/services/layer-demo-session-service"
import {
  buildPaginationMeta,
  normalizePagination,
} from "@/src/server/utils/pagination"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHistoryRecord,
  LayerDemoHistoryStatus,
  LayerDemoNode,
} from "@/types/layer-demo"

type LayerDemoHistoryRow = typeof layerDemoSessions.$inferSelect

function toHistoryStatus(
  status: LayerDemoFlipbookSession["openFlipbookStatus"] | LayerDemoHistoryStatus | undefined,
): LayerDemoHistoryStatus {
  if (status === "root_ready") return "root_ready"
  if (status === "ready") return "ready"
  if (status === "partial_ready") return "partial_ready"
  if (status === "paused") return "paused"
  if (status === "failed") return "failed"
  if (status === "processing") return "processing"
  if (status === "queued") return "queued"
  return "processing"
}

function summarizeSession(session: LayerDemoFlipbookSession) {
  const nodes = Object.values(session.nodes)
  const readyNodes = nodes.filter((node) => Boolean(node.imageUrl))
  const rootNode = session.nodes[session.rootNodeId]
  const previewNode = rootNode?.imageUrl ? rootNode : readyNodes[0]
  return {
    title: rootNode?.title || rootNode?.userPrompt || session.rootNodeId,
    prompt: rootNode?.userPrompt || rootNode?.title || "",
    previewImageUrl: previewNode?.imageUrl ?? null,
    status: toHistoryStatus(session.openFlipbookStatus),
    rootNodeId: session.rootNodeId,
    nodeCount: nodes.length,
    hotspotCount: readyNodes.reduce(
      (total, node) => total + node.hotspots.length,
      0,
    ),
    maxDepth: session.maxDepth,
    errorMessage: session.openFlipbookError ?? null,
  }
}

function serializeHistoryRecord(row: LayerDemoHistoryRow): LayerDemoHistoryRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    prompt: row.prompt,
    title: row.title,
    previewImageUrl: row.previewImageUrl,
    status: row.status as LayerDemoHistoryStatus,
    rootNodeId: row.rootNodeId,
    nodeCount: row.nodeCount,
    hotspotCount: row.hotspotCount,
    maxDepth: row.maxDepth,
    storageRoot: row.storageRoot,
    errorMessage: row.errorMessage,
    statusSnapshot: (row.statusSnapshot as LayerDemoHistoryRecord["statusSnapshot"]) ?? undefined,
    retryableFailedJobCount: row.retryableFailedJobCount,
    lastProgressMessage: row.lastProgressMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function getStorageRoot(sessionId: string) {
  return `${process.env.LAYER_DEMO_SESSION_ROOT?.trim() || ".layer-demo/sessions"}/${sessionId}`
}

async function buildHistoryJobSnapshot(sessionId: string) {
  const jobs = await readLayerDemoJobs(sessionId).catch(() => ({}))
  const session = await readLayerDemoSession(sessionId).catch(() => null)
  const derived = session
    ? deriveLayerDemoSessionState({
        session,
        jobs,
      })
    : null
  const retryableFailedJobs =
    derived?.retryableFailedJobs ?? listRetryableFailedJobs(jobs)
  const enhancementSummary =
    derived?.enhancementSummary ?? summarizeLayerDemoEnhancementJobs(jobs)
  const failedRootJob = Object.values(jobs)
    .filter((job) => job.status === "failed" && job.type === "root_image")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const pendingJobs = Object.values(jobs)
    .filter((job) => job.status === "queued" || job.status === "running" || job.status === "paused")
    .reduce<Partial<Record<string, number>>>((acc, job) => {
      acc[job.type] = (acc[job.type] ?? 0) + 1
      return acc
    }, {})
  return {
    retryableFailedJobCount: retryableFailedJobs.length,
    lastProgressMessage: enhancementSummary.lastMessage ?? failedRootJob?.error?.message ?? null,
    statusSnapshot: {
      ...(derived?.session.statusSnapshot ?? {}),
      retryableFailedJobs: retryableFailedJobs.length,
      pendingJobs,
      ...(enhancementSummary.lastMessage
        ? { lastProgressMessage: enhancementSummary.lastMessage }
        : {}),
      ...(failedRootJob?.type ? { failedJobType: failedRootJob.type } : {}),
      ...(failedRootJob?.error?.code ? { failedJobCode: failedRootJob.error.code } : {}),
    },
  }
}

export async function createLayerDemoHistoryRecord(input: {
  userId: number
  sessionId: string
  prompt: string
  rootNodeId: string
  maxDepth: number
}) {
  await ensureDatabaseSchema()
  const now = nowIso()
  await db
    .insert(layerDemoSessions)
    .values({
      sessionId: input.sessionId,
      userId: input.userId,
      prompt: input.prompt,
      title: input.prompt.slice(0, 160),
      previewImageUrl: null,
      status: "queued",
      rootNodeId: input.rootNodeId,
      nodeCount: 1,
      hotspotCount: 0,
      maxDepth: input.maxDepth,
      storageRoot: getStorageRoot(input.sessionId),
      errorMessage: null,
      statusSnapshot: {
        retryableFailedJobs: 0,
        pendingJobs: {
          root_image: 1,
        },
        lastProgressMessage: "任务已创建，等待生成插画",
      },
      retryableFailedJobCount: 0,
      lastProgressMessage: "任务已创建，等待生成插画",
      createdAt: now,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        prompt: input.prompt,
        title: input.prompt.slice(0, 160),
        status: "queued",
        rootNodeId: input.rootNodeId,
        maxDepth: input.maxDepth,
        statusSnapshot: {
          retryableFailedJobs: 0,
          pendingJobs: {
            root_image: 1,
          },
          lastProgressMessage: "任务已创建，等待生成插画",
        },
        retryableFailedJobCount: 0,
        lastProgressMessage: "任务已创建，等待生成插画",
        updatedAt: now,
      },
    })
}

export async function syncLayerDemoHistoryFromSession(input: {
  sessionId: string
  fallbackStatus?: LayerDemoHistoryStatus
  errorMessage?: string | null
}) {
  await ensureDatabaseSchema()
  const session = await readLayerDemoSession(input.sessionId).catch(() => null)
  if (!session) return
  const summary = summarizeSession(session)
  const jobSnapshot = await buildHistoryJobSnapshot(input.sessionId)
  const now = nowIso()
  await db
    .update(layerDemoSessions)
    .set({
      prompt: summary.prompt || undefined,
      title: summary.title.slice(0, 160),
      previewImageUrl: summary.previewImageUrl,
      status: input.fallbackStatus ?? summary.status,
      rootNodeId: summary.rootNodeId,
      nodeCount: summary.nodeCount,
      hotspotCount: summary.hotspotCount,
      maxDepth: summary.maxDepth,
      errorMessage: input.errorMessage ?? summary.errorMessage,
      statusSnapshot: {
        ...(session.statusSnapshot ?? {}),
        ...(jobSnapshot.statusSnapshot ?? {}),
      },
      retryableFailedJobCount: jobSnapshot.retryableFailedJobCount,
      lastProgressMessage: jobSnapshot.lastProgressMessage,
      updatedAt: now,
    })
    .where(eq(layerDemoSessions.sessionId, input.sessionId))
}

export async function updateLayerDemoHistoryRootReady(input: {
  sessionId: string
  rootNode: LayerDemoNode
}) {
  await ensureDatabaseSchema()
  const session = await readLayerDemoSession(input.sessionId).catch(() => null)
  const jobSnapshot = await buildHistoryJobSnapshot(input.sessionId)
  const summary = session
    ? summarizeSession(session)
    : {
        title: input.rootNode.title,
        prompt: input.rootNode.userPrompt,
        previewImageUrl: input.rootNode.imageUrl || null,
        status: "root_ready" as LayerDemoHistoryStatus,
        rootNodeId: input.rootNode.id,
        nodeCount: 1,
        hotspotCount: input.rootNode.hotspots.length,
        maxDepth: 3,
        errorMessage: null,
      }
  await db
    .update(layerDemoSessions)
    .set({
      prompt: summary.prompt || input.rootNode.userPrompt,
      title: summary.title.slice(0, 160),
      previewImageUrl: summary.previewImageUrl,
      status: "root_ready",
      rootNodeId: summary.rootNodeId,
      nodeCount: summary.nodeCount,
      hotspotCount: summary.hotspotCount,
      maxDepth: summary.maxDepth,
      errorMessage: null,
      statusSnapshot: {
        ...(session?.statusSnapshot ?? {}),
        ...(jobSnapshot.statusSnapshot ?? {}),
        rootReadyAt: nowIso(),
      },
      retryableFailedJobCount: jobSnapshot.retryableFailedJobCount,
      lastProgressMessage:
        jobSnapshot.lastProgressMessage ?? "根页已可学习，正在继续生成后续内容",
      updatedAt: nowIso(),
    })
    .where(eq(layerDemoSessions.sessionId, input.sessionId))
}

export async function updateLayerDemoHistoryFailed(input: {
  sessionId: string
  message: string
}) {
  await ensureDatabaseSchema()
  const jobSnapshot = await buildHistoryJobSnapshot(input.sessionId)
  await db
    .update(layerDemoSessions)
    .set({
      status: "failed",
      errorMessage: input.message.slice(0, 500),
      statusSnapshot: {
        ...(jobSnapshot.statusSnapshot ?? {}),
      },
      retryableFailedJobCount: jobSnapshot.retryableFailedJobCount,
      lastProgressMessage: jobSnapshot.lastProgressMessage,
      updatedAt: nowIso(),
    })
    .where(eq(layerDemoSessions.sessionId, input.sessionId))
}

export async function listLayerDemoHistoryByUser(input: {
  userId: number
  page?: number
  pageSize?: number
}) {
  await ensureDatabaseSchema()
  const { page, pageSize, offset } = normalizePagination({
    page: input.page,
    pageSize: input.pageSize,
    maxPageSize: 50,
  })
  const where = eq(layerDemoSessions.userId, input.userId)
  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(layerDemoSessions)
      .where(where)
      .orderBy(desc(layerDemoSessions.updatedAt))
      .limit(pageSize)
      .offset(offset),
    db.select({ total: count() }).from(layerDemoSessions).where(where),
  ])

  return {
    items: rows.map(serializeHistoryRecord),
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}

export async function getLayerDemoHistorySessionForUser(input: {
  userId: number
  sessionId: string
}) {
  await ensureDatabaseSchema()
  const [row] = await db
    .select()
    .from(layerDemoSessions)
    .where(
      and(
        eq(layerDemoSessions.userId, input.userId),
        eq(layerDemoSessions.sessionId, input.sessionId),
      ),
    )
    .limit(1)
  if (!row) return null

  const session = await readLayerDemoSession(input.sessionId)
  return {
    record: serializeHistoryRecord(row),
    session,
  }
}
