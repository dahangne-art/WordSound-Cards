import "server-only"

import { randomUUID } from "node:crypto"

import {
  generateDrilldownNode,
  toLayerDemoDrilldownErrorResponse,
} from "@/src/server/services/layer-demo-drilldown-service"
import {
  enhanceLayerDemoPage,
  generateLayerDemoBasePage,
  generateLayerDemoPage,
  toLayerDemoErrorResponse,
} from "@/src/server/services/layer-demo-service"
import {
  canDrillNode,
  createRootNodeFromPage,
  findChildNodeByHotspot,
  findTransitionByNodes,
  readLayerDemoSession,
  toLayerDemoSessionErrorResponse,
  updateNodeHotspotDrillState,
  writeLayerDemoSession,
} from "@/src/server/services/layer-demo-session-service"
import { generateTransition } from "@/src/server/services/layer-demo-transition-service"
import { trackTransition } from "@/src/server/services/layer-demo-video-track-service"
import {
  assertLayerDemoCreditsAvailable,
  chargeLayerDemoJobOnSuccess,
  getLayerDemoJobCostCredits,
  markLayerDemoJobFailedUncharged,
  prepareLayerDemoJobBilling,
  refundLayerDemoJob,
} from "@/src/server/services/layer-demo-billing-service"
import { getLayerDemoBudgetSnapshot } from "@/src/server/services/layer-demo-budget-service"
import {
  createLayerDemoJob,
  listRetryableFailedJobs,
  markLayerDemoJobFailed,
  markLayerDemoJobReady,
  markLayerDemoJobRunning,
  readLayerDemoJob,
  readLayerDemoJobs,
  summarizeLayerDemoEnhancementJobs,
} from "@/src/server/services/layer-demo-job-store"
import {
  syncLayerDemoHistoryFromSession,
  updateLayerDemoHistoryFailed,
  updateLayerDemoHistoryRootReady,
} from "@/src/server/services/layer-demo-history-service"
import {
  generateLayerDemoLoopTailImage,
  generateLayerDemoNodeLoopVideo,
} from "@/src/server/services/layer-demo-loop-video-service"
import { judgeLayerDemoLoopQuality } from "@/src/server/services/layer-demo-loop-quality-service"
import { trackLayerDemoNodeLoop } from "@/src/server/services/layer-demo-loop-track-service"
import { createLayerDemoNodeMotionPlan } from "@/src/server/services/layer-demo-motion-plan-service"
import { judgeLayerDemoNodeAcceptance } from "@/src/server/services/layer-demo-acceptance-service"
import { runOpenFlipbookQueued } from "@/src/server/openflipbook/local-queue"
import {
  normalizeLayerDemoGenerationSettings,
} from "@/lib/layer-demo-generation-settings"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoDrillRequest,
  LayerDemoDrillResponse,
  LayerDemoFlipbookSession,
  LayerDemoGenerationSettings,
  LayerDemoHotspot,
  LayerDemoJob,
  LayerDemoJobProgressStage,
  LayerDemoNode,
  LayerDemoPage,
  LayerDemoSessionCreateResponse,
  LayerDemoTaskStatusResponse,
  LayerDemoTransition,
} from "@/types/layer-demo"

const PROMPT_MAX_LENGTH = 120
const IMAGE_WIDTH = 1536
const IMAGE_HEIGHT = 864

export class LayerDemoAsyncWorkflowError extends Error {
  status: number
  exposeMessage: string

  constructor(
    message: string,
    options?: {
      status?: number
      exposeMessage?: string
    },
  ) {
    super(message)
    this.name = "LayerDemoAsyncWorkflowError"
    this.status = options?.status ?? 500
    this.exposeMessage = options?.exposeMessage ?? message
  }
}

function sanitizePrompt(value: unknown) {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim()
    : ""
}

function clampPrompt(value: unknown) {
  const prompt = sanitizePrompt(value)
  if (!prompt) {
    throw new LayerDemoAsyncWorkflowError("missing prompt", {
      status: 400,
      exposeMessage: "请输入场景或主题",
    })
  }
  if (prompt.length > PROMPT_MAX_LENGTH) {
    throw new LayerDemoAsyncWorkflowError("prompt too long", {
      status: 400,
      exposeMessage: `主题最多 ${PROMPT_MAX_LENGTH} 个字符`,
    })
  }
  return prompt
}

function readEnvInteger(name: string, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

function readEnvBoolean(name: string, fallback: boolean) {
  const raw = process.env[name]?.trim().toLowerCase()
  if (!raw) return fallback
  if (["1", "true", "yes", "on"].includes(raw)) return true
  if (["0", "false", "no", "off"].includes(raw)) return false
  return fallback
}

function progress(stage: LayerDemoJobProgressStage, message: string) {
  return {
    stage,
    message,
  }
}

function progressWithPercent(
  stage: LayerDemoJobProgressStage,
  message: string,
  percent: number,
) {
  return {
    stage,
    message,
    percent: Math.max(0, Math.min(100, Math.trunc(percent))),
  }
}

function createAttemptGroup(scope: "root" | "detail" | "transition" | "loop" | "prefetch") {
  return `${scope}_${randomUUID()}`
}

function retryAttemptGroup(job: LayerDemoJob) {
  if (job.attemptGroup) return job.attemptGroup
  if (job.resultScope === "root") return createAttemptGroup("root")
  if (job.resultScope === "detail") return createAttemptGroup("detail")
  if (job.resultScope === "transition") return createAttemptGroup("transition")
  if (job.resultScope === "prefetch") return createAttemptGroup("prefetch")
  return createAttemptGroup("loop")
}

function rootJobDefaults() {
  return {
    blocking: true,
    retryable: true,
    resultScope: "root" as const,
  }
}

function enhancementJobDefaults(scope: "root" | "loop" | "prefetch" | "transition") {
  return {
    blocking: false,
    retryable: true,
    resultScope: scope,
  }
}

function exposeError(error: unknown, fallbackMessage = "生成失败，请稍后重试") {
  return (
    toLayerDemoDrilldownErrorResponse(error) ??
    toLayerDemoSessionErrorResponse(error) ??
    toLayerDemoErrorResponse(error) ?? {
      message: error instanceof Error ? error.message : fallbackMessage,
      status: 500,
    }
  )
}

function createPlaceholderRootNode(input: {
  rootNodeId: string
  prompt: string
}): LayerDemoNode {
  const now = nowIso()
  return {
    id: input.rootNodeId,
    userPrompt: input.prompt,
    imagePrompt: "",
    imageUrl: "",
    imageWidth: IMAGE_WIDTH,
    imageHeight: IMAGE_HEIGHT,
    hotspots: [],
    diagnostics: {
      imageModel: "pending",
      visionModel: "pending",
      createdAt: now,
      rawHotspotCount: 0,
      filteredHotspotCount: 0,
      warnings: ["root_image_pending"],
    },
    depth: 0,
    title: input.prompt,
    childNodeIds: [],
    createdAt: now,
  }
}

function createInitialSession(input: {
  sessionId: string
  rootNode: LayerDemoNode
  generationSettings: LayerDemoGenerationSettings
}): LayerDemoFlipbookSession {
  const now = nowIso()
  return {
    id: input.sessionId,
    rootNodeId: input.rootNode.id,
    currentNodeId: input.rootNode.id,
    nodes: {
      [input.rootNode.id]: input.rootNode,
    },
    transitions: {},
    tracks: {},
    history: [input.rootNode.id],
    maxDepth: Math.max(
      1,
      Math.min(8, Number.parseInt(process.env.LAYER_DEMO_MAX_DEPTH ?? "3", 10) || 3),
    ),
    generationSettings: input.generationSettings,
    openFlipbookStatus: "creating",
    statusSnapshot: {
      retryableFailedJobs: 0,
      pendingJobs: {
        root_image: 1,
      },
      lastProgressMessage: "任务已创建，等待生成插画",
    },
    createdAt: now,
    updatedAt: now,
  }
}

async function updateSessionStatusSnapshot(input: {
  sessionId: string
  patch: Partial<NonNullable<LayerDemoFlipbookSession["statusSnapshot"]>>
}) {
  const session = await readLayerDemoSession(input.sessionId)
  const nextSnapshot = {
    retryableFailedJobs: session.statusSnapshot?.retryableFailedJobs ?? 0,
    pendingJobs: session.statusSnapshot?.pendingJobs ?? {},
    ...(session.statusSnapshot ?? {}),
    ...input.patch,
  }
  return writeLayerDemoSession({
    ...session,
    statusSnapshot: nextSnapshot,
  })
}

async function writeNodeToSession(input: {
  sessionId: string
  node: LayerDemoNode
}) {
  const session = await readLayerDemoSession(input.sessionId)
  const nextSession: LayerDemoFlipbookSession = {
    ...session,
    nodes: {
      ...session.nodes,
      [input.node.id]: input.node,
    },
    openFlipbookStatus:
      input.node.depth === 0 || session.openFlipbookStatus === "root_ready"
        ? "root_ready"
        : session.openFlipbookStatus,
  }
  if (input.node.parentId) {
    const parent = nextSession.nodes[input.node.parentId]
    if (parent && !parent.childNodeIds.includes(input.node.id)) {
      nextSession.nodes[input.node.parentId] = {
        ...parent,
        childNodeIds: [...parent.childNodeIds, input.node.id],
      }
    }
  }
  return writeLayerDemoSession(nextSession)
}

async function markRootSessionFailed(input: {
  sessionId: string
  rootNodeId: string
  message: string
  failedJobType?: LayerDemoJob["type"]
  failedJobCode?: string
}) {
  const session = await readLayerDemoSession(input.sessionId).catch(() => null)
  if (!session) return
  const rootNode = session.nodes[input.rootNodeId]
  if (!rootNode) return
  await writeLayerDemoSession({
    ...session,
    openFlipbookStatus: "failed",
    openFlipbookError: input.message.slice(0, 220),
    statusSnapshot: {
      retryableFailedJobs: session.statusSnapshot?.retryableFailedJobs ?? 0,
      pendingJobs: session.statusSnapshot?.pendingJobs ?? {},
      ...(session.statusSnapshot ?? {}),
      ...(input.failedJobType ? { failedJobType: input.failedJobType } : {}),
      ...(input.failedJobCode ? { failedJobCode: input.failedJobCode } : {}),
      lastProgressMessage: input.message.slice(0, 220),
    },
    nodes: {
      ...session.nodes,
      [input.rootNodeId]: {
        ...rootNode,
        diagnostics: {
          ...rootNode.diagnostics,
          warnings: [
            ...rootNode.diagnostics.warnings.filter(
              (warning) => warning !== "root_image_pending",
            ),
            "root_image_failed",
          ],
        },
      },
    },
  }).catch(() => undefined)
}

async function markSessionPartialReady(input: {
  sessionId: string
  message: string
  reason: string
  failedJobType?: LayerDemoJob["type"]
  failedJobCode?: string
}) {
  const session = await readLayerDemoSession(input.sessionId).catch(() => null)
  if (!session) return
  const jobs = await readLayerDemoJobs(input.sessionId).catch(() => ({}))
  const retryableFailedJobs = listRetryableFailedJobs(jobs).length
  await writeLayerDemoSession({
    ...session,
    openFlipbookStatus:
      session.openFlipbookStatus === "failed" ? session.openFlipbookStatus : "partial_ready",
    openFlipbookError:
      session.openFlipbookStatus === "failed"
        ? session.openFlipbookError
        : input.message.slice(0, 220),
    statusSnapshot: {
      retryableFailedJobs,
      pendingJobs: session.statusSnapshot?.pendingJobs ?? {},
      ...(session.statusSnapshot ?? {}),
      partialReadyReason: input.reason,
      ...(input.failedJobType ? { failedJobType: input.failedJobType } : {}),
      ...(input.failedJobCode ? { failedJobCode: input.failedJobCode } : {}),
      lastProgressMessage: input.message.slice(0, 220),
    },
  }).catch(() => undefined)
}

function rootPrimaryProgress(input: {
  status: "queued" | "running" | "ready" | "failed"
  stage?: LayerDemoJobProgressStage
  session?: LayerDemoFlipbookSession
  job?: LayerDemoJob | null
}) {
  if (input.status === "failed") {
    return {
      code: "root_failed",
      label: input.job?.error?.message ?? "根页生成失败",
    }
  }
  if (input.session?.openFlipbookStatus === "root_ready") {
    return {
      code: "root_ready",
      label: "页面已可学习",
      percent: 100,
    }
  }
  if (input.stage === "vision_analysis") {
    return {
      code: "detecting_hotspots",
      label: "正在识别可学习物品",
      percent: input.job?.progress?.percent ?? 68,
    }
  }
  if (input.stage === "persisting") {
    return {
      code: "persisting_root",
      label: "正在保存根页",
      percent: input.job?.progress?.percent ?? 92,
    }
  }
  if (input.status === "queued") {
    return {
      code: "queued",
      label: "任务已创建，等待生成插画",
      percent: 5,
    }
  }
  return {
    code: "generating_image",
    label: "正在生成场景图",
    percent: input.job?.progress?.percent ?? 32,
  }
}

function buildEnhancementSecondaryProgress(input: {
  session: LayerDemoFlipbookSession
  summary: ReturnType<typeof summarizeLayerDemoEnhancementJobs>
}) {
  if (input.session.openFlipbookStatus === "paused") {
    return {
      code: "paused_budget",
      label: "预算或余额限制导致后续增强暂停",
    }
  }
  if (input.session.openFlipbookStatus === "partial_ready") {
    return {
      code: "partial_ready",
      label:
        input.summary.lastMessage ?? "页面已可学习，部分增强失败或暂停，可稍后继续",
    }
  }
  if (input.summary.running > 0) {
    return {
      code: "enhancement_running",
      label: input.summary.lastMessage ?? "页面已可学习，正在补充精准描边和动效",
    }
  }
  if (input.session.openFlipbookStatus === "ready") {
    return {
      code: "enhancement_ready",
      label: "当前计划的增强任务已处理完成",
    }
  }
  return undefined
}

function findJobByType(input: {
  jobs: Record<string, LayerDemoJob>
  type: LayerDemoJob["type"]
  targetNodeId?: string
  targetHotspotId?: string
  parentNodeId?: string
  targetTransitionId?: string
}) {
  return (
    Object.values(input.jobs)
      .filter((job) => job.type === input.type)
      .filter((job) =>
        input.targetNodeId ? job.targetNodeId === input.targetNodeId : true,
      )
      .filter((job) =>
        input.targetHotspotId ? job.targetHotspotId === input.targetHotspotId : true,
      )
      .filter((job) =>
        input.parentNodeId ? job.parentNodeId === input.parentNodeId : true,
      )
      .filter((job) =>
        input.targetTransitionId
          ? job.targetTransitionId === input.targetTransitionId
          : true,
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  )
}

function activeOrReadyJob(job: LayerDemoJob) {
  return job.status === "queued" || job.status === "running" || job.status === "ready"
}

function queuedOrRunningJob(job: LayerDemoJob) {
  return job.status === "queued" || job.status === "running"
}

function jobBillingUserId(job: LayerDemoJob, fallbackUserId?: number) {
  return job.billing?.userId && job.billing.userId > 0
    ? job.billing.userId
    : fallbackUserId
}

function getSessionSettings(session: LayerDemoFlipbookSession) {
  return normalizeLayerDemoGenerationSettings(session.generationSettings)
}

function shouldGenerateLoopForNode(
  session: LayerDemoFlipbookSession,
  node: LayerDemoNode,
) {
  const settings = getSessionSettings(session)
  if (settings.pageMotionMode === "off") return false
  if (settings.pageMotionMode === "root_only") return node.depth === 0
  return true
}

function shouldGenerateTransitionOnClick(session: LayerDemoFlipbookSession) {
  const settings = getSessionSettings(session)
  return settings.transitionVideoMode !== "off"
}

function shouldPrefetchTransition(session: LayerDemoFlipbookSession) {
  const settings = getSessionSettings(session)
  return settings.transitionVideoMode === "prefetch"
}

function getPrefetchBatchSize() {
  return readEnvInteger("LAYER_DEMO_PREFETCH_BATCH_SIZE", 3, 1, 8)
}

function hasBudgetForJob(input: {
  session: LayerDemoFlipbookSession
  jobs: Record<string, LayerDemoJob>
  jobType: LayerDemoJob["type"]
}) {
  const settings = getSessionSettings(input.session)
  if (!settings.stopWhenBudgetExceeded) return true
  const budget = getLayerDemoBudgetSnapshot({
    session: input.session,
    jobs: input.jobs,
  })
  return (
    budget.chargedCredits +
      budget.pendingChargeCredits +
      getLayerDemoJobCostCredits(input.jobType) <=
    budget.capCredits
  )
}

async function pauseSessionForBudget(input: {
  sessionId: string
  message: string
}) {
  const session = await readLayerDemoSession(input.sessionId)
  await writeLayerDemoSession({
    ...session,
    openFlipbookStatus: "paused",
    openFlipbookError: input.message,
  }).catch(() => undefined)
}

async function ensureLayerDemoTransitionJob(input: {
  userId?: number
  sessionId: string
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "transition_video",
    targetNodeId: input.childNode.id,
    targetHotspotId: input.hotspot.id,
    parentNodeId: input.parentNode.id,
  })
  if (existing && activeOrReadyJob(existing)) return existing
  const session = await readLayerDemoSession(input.sessionId)
  if (!hasBudgetForJob({ session, jobs, jobType: "transition_video" })) {
    await pauseSessionForBudget({
      sessionId: input.sessionId,
      message: "预算不足，已暂停跳转视频预生成",
    })
    throw new LayerDemoAsyncWorkflowError("budget exceeded", {
      status: 402,
      exposeMessage: "预算不足，已暂停跳转视频预生成",
    })
  }
  if (input.userId) {
    await assertLayerDemoCreditsAvailable({
      userId: input.userId,
      jobType: "transition_video",
      message: "余额不足，生成转场视频需要 50 credits",
    })
  }
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "transition_video",
    ...enhancementJobDefaults("transition"),
    attemptGroup: createAttemptGroup("transition"),
    targetNodeId: input.childNode.id,
    targetHotspotId: input.hotspot.id,
    parentNodeId: input.parentNode.id,
    progress: progress("queued", "转场动画排队中"),
  })
  try {
    if (input.userId) {
      await prepareLayerDemoJobBilling({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: job.id,
        jobType: "transition_video",
      })
    }
  } catch (error) {
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: job.id,
      code: "transition_billing_failed",
      message: error instanceof Error ? error.message : "转场扣费失败",
    }).catch(() => undefined)
    throw error
  }
  await updateNodeHotspotDrillState({
    sessionId: input.sessionId,
    nodeId: input.parentNode.id,
    hotspotId: input.hotspot.id,
    drill: {
      childNodeId: input.childNode.id,
      state: "generating_transition",
    },
  }).catch(() => undefined)
  return job
}

async function updateSessionOpenFlipbookStatus(input: {
  sessionId: string
  status: LayerDemoFlipbookSession["openFlipbookStatus"]
}) {
  const session = await readLayerDemoSession(input.sessionId)
  return writeLayerDemoSession({
    ...session,
    openFlipbookStatus: input.status,
  })
}

function findDetailJobByHotspot(input: {
  jobs: Record<string, LayerDemoJob>
  parentNodeId: string
  hotspotId: string
}) {
  return findJobByType({
    jobs: input.jobs,
    type: "detail_image",
    targetHotspotId: input.hotspotId,
    parentNodeId: input.parentNodeId,
  })
}

async function createPrefetchDetailJob(input: {
  userId?: number
  sessionId: string
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  const childNodeId = `ldn_${randomUUID()}`
  const session = await readLayerDemoSession(input.sessionId)
  const jobs = await readLayerDemoJobs(input.sessionId)
  if (!hasBudgetForJob({ session, jobs, jobType: "detail_image" })) {
    await pauseSessionForBudget({
      sessionId: input.sessionId,
      message: "预算不足，已暂停预生成后续页面",
    })
    throw new LayerDemoAsyncWorkflowError("budget exceeded", {
      status: 402,
      exposeMessage: "预算不足，已暂停预生成后续页面",
    })
  }
  if (input.userId) {
    await assertLayerDemoCreditsAvailable({
      userId: input.userId,
      jobType: "detail_image",
      message: "余额不足，生成细节页需要 8 credits",
    })
  }
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "detail_image",
    blocking: false,
    retryable: true,
    resultScope: "detail",
    attemptGroup: createAttemptGroup("detail"),
    targetNodeId: childNodeId,
    targetHotspotId: input.hotspot.id,
    parentNodeId: input.parentNode.id,
    progress: progress("queued", "细节页排队中"),
  })
  try {
    if (input.userId) {
      await prepareLayerDemoJobBilling({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: job.id,
        jobType: "detail_image",
      })
    }
  } catch (error) {
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: job.id,
      code: "detail_billing_failed",
      message: error instanceof Error ? error.message : "细节页扣费失败",
    }).catch(() => undefined)
    throw error
  }
  await updateNodeHotspotDrillState({
    sessionId: input.sessionId,
    nodeId: input.parentNode.id,
    hotspotId: input.hotspot.id,
    drill: {
      childNodeId,
      state: "queued",
    },
  }).catch(() => undefined)
  return job
}

function layerDemoLoopVideoEnabled() {
  return (
    process.env.LAYER_DEMO_GENERATE_LOOP_VIDEO ??
    process.env.OPENFLIPBOOK_GENERATE_LOOP_VIDEO ??
    "false"
  ).toLowerCase() !== "false"
}

function layerDemoLoopRetryLimit() {
  return readEnvInteger("LAYER_DEMO_LOOP_RETRY_LIMIT", 2, 0, 5)
}

async function retryLayerDemoLoopJob(input: {
  sessionId: string
  failedJob: LayerDemoJob
  type: LayerDemoJob["type"]
  message: string
}) {
  if (!input.failedJob.targetNodeId) return null
  if (input.failedJob.retryCount >= layerDemoLoopRetryLimit()) return null
  return createLayerDemoJob({
    sessionId: input.sessionId,
    type: input.type,
    blocking: false,
    retryable: true,
    resultScope:
      input.type === "transition_video"
        ? "transition"
        : input.type === "detail_image"
          ? "detail"
          : "loop",
    retryOfJobId: input.failedJob.id,
    attemptGroup: input.failedJob.attemptGroup ?? createAttemptGroup("loop"),
    targetNodeId: input.failedJob.targetNodeId,
    parentNodeId: input.failedJob.parentNodeId,
    targetHotspotId: input.failedJob.targetHotspotId,
    targetTransitionId: input.failedJob.targetTransitionId,
    retryCount: input.failedJob.retryCount + 1,
    dependsOn: [input.failedJob.id],
    progress: progress("queued", input.message),
  })
}

async function appendNodeWarning(input: {
  sessionId: string
  nodeId: string
  warning: string
}) {
  const session = await readLayerDemoSession(input.sessionId).catch(() => null)
  const node = session?.nodes[input.nodeId]
  if (!node) return
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...node,
      diagnostics: {
        ...node.diagnostics,
        warnings: [
          ...node.diagnostics.warnings.filter(
            (warning) => warning !== input.warning,
          ),
          input.warning,
        ],
      },
    },
  }).catch(() => undefined)
}

async function queueLayerDemoMotionPlanJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  if (!layerDemoLoopVideoEnabled()) return null
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "motion_plan",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "motion_plan",
    ...enhancementJobDefaults("loop"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "页面动效导演排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "motion_plan_queued",
          ),
          "motion_plan_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoLoopTailJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "loop_tail_image",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "loop_tail_image",
    ...enhancementJobDefaults("loop"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "页面尾帧排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_tail_queued",
          ),
          "loop_tail_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoLoopVideoJob(input: {
  userId?: number
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "loop_video",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const session = await readLayerDemoSession(input.sessionId)
  if (!hasBudgetForJob({ session, jobs, jobType: "loop_video" })) {
    await pauseSessionForBudget({
      sessionId: input.sessionId,
      message: "预算不足，已暂停页面动效生成",
    })
    throw new LayerDemoAsyncWorkflowError("budget exceeded", {
      status: 402,
      exposeMessage: "预算不足，已暂停页面动效生成",
    })
  }
  if (input.userId) {
    await assertLayerDemoCreditsAvailable({
      userId: input.userId,
      jobType: "loop_video",
      message: "余额不足，生成页面动画需要 50 credits",
    })
  }
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "loop_video",
    ...enhancementJobDefaults("loop"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "页面循环动画排队中"),
  })
  try {
    if (input.userId) {
      await prepareLayerDemoJobBilling({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: job.id,
        jobType: "loop_video",
      })
    }
  } catch (error) {
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: job.id,
      code: "loop_video_billing_failed",
      message: error instanceof Error ? error.message : "页面动画扣费失败",
    }).catch(() => undefined)
    throw error
  }
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_video_queued",
          ),
          "loop_video_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoLoopTrackJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "loop_track",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "loop_track",
    ...enhancementJobDefaults("loop"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "页面对象追踪排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_track_queued",
          ),
          "loop_track_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoLoopQualityJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "loop_quality",
    targetNodeId: input.node.id,
  })
  if (existing && activeOrReadyJob(existing)) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "loop_quality",
    ...enhancementJobDefaults("loop"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "页面动效质量检查排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "loop_quality_queued",
          ),
          "loop_quality_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoRootEnhancementJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "root_hotspot_enhancement",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "root_hotspot_enhancement",
    ...enhancementJobDefaults("root"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "首页精准描边排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "root_hotspot_enhancement_queued",
          ),
          "root_hotspot_enhancement_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

async function queueLayerDemoRootPrefetchJob(input: {
  sessionId: string
  node: LayerDemoNode
  dependsOn?: string[]
}) {
  const jobs = await readLayerDemoJobs(input.sessionId)
  const existing = findJobByType({
    jobs,
    type: "root_prefetch",
    targetNodeId: input.node.id,
  })
  if (existing && queuedOrRunningJob(existing)) return existing
  if (existing && existing.status === "ready" && !input.dependsOn?.length) return existing
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "root_prefetch",
    ...enhancementJobDefaults("prefetch"),
    attemptGroup: input.node.id,
    targetNodeId: input.node.id,
    ...(input.dependsOn?.length ? { dependsOn: input.dependsOn } : {}),
    progress: progress("queued", "首页预生成排队中"),
  })
  await writeNodeToSession({
    sessionId: input.sessionId,
    node: {
      ...input.node,
      diagnostics: {
        ...input.node.diagnostics,
        warnings: [
          ...input.node.diagnostics.warnings.filter(
            (warning) => warning !== "root_prefetch_queued",
          ),
          "root_prefetch_queued",
        ],
      },
    },
  }).catch(() => undefined)
  return job
}

export async function createLayerDemoSessionAsync(input: {
  prompt: unknown
  generationSettings?: unknown
}): Promise<LayerDemoSessionCreateResponse> {
  const prompt = clampPrompt(input.prompt)
  const settings = normalizeLayerDemoGenerationSettings(input.generationSettings)
  const sessionId = `lds_${randomUUID()}`
  const rootNodeId = `ld_${randomUUID()}`
  const rootNode = createPlaceholderRootNode({
    rootNodeId,
    prompt,
  })
  const session = await writeLayerDemoSession(
    createInitialSession({
      sessionId,
      rootNode,
      generationSettings: settings,
    }),
  )
  const job = await createLayerDemoJob({
    sessionId,
    type: "root_image",
    ...rootJobDefaults(),
    attemptGroup: createAttemptGroup("root"),
    targetNodeId: rootNodeId,
    progress: progress("queued", "任务已创建，等待生成插画"),
  })
  const budget = getLayerDemoBudgetSnapshot({
    session,
    jobs: {
      [job.id]: job,
    },
  })
  return {
    job,
    session: {
      ...session,
      budget,
    },
    sessionId,
    rootNodeId,
    prompt,
    rootJobId: job.id,
    ready: false,
    status: "queued",
    message: "任务已创建，正在后台生成插画和可点击单词",
    settings,
    budget,
  }
}

export async function runLayerDemoFirstLayerPrefetch(input: {
  userId?: number
  sessionId: string
  parentNodeId: string
  limit?: number
  runImmediately?: boolean
}) {
  let session = await readLayerDemoSession(input.sessionId)
  const settings = getSessionSettings(session)
  if (settings.pregenerationDepth < 2) {
    await updateSessionOpenFlipbookStatus({
      sessionId: input.sessionId,
      status: "ready",
    }).catch(() => undefined)
    return []
  }
  const parentNode = session.nodes[input.parentNodeId]
  if (!parentNode || !parentNode.imageUrl || !canDrillNode(parentNode, session.maxDepth)) {
    return []
  }

  const limit =
    input.limit ?? Math.min(parentNode.hotspots.length, getPrefetchBatchSize())
  const shouldPrefetchTransitions = shouldPrefetchTransition(session)
  const jobs = await readLayerDemoJobs(input.sessionId)
  const selectedHotspots = parentNode.hotspots
    .filter((hotspot) => !findChildNodeByHotspot(session, parentNode.id, hotspot.id))
    .filter((hotspot) => {
      const existing = findDetailJobByHotspot({
        jobs,
        parentNodeId: parentNode.id,
        hotspotId: hotspot.id,
      })
      return !existing
    })
    .slice(0, limit)

  if (!selectedHotspots.length) {
    await updateSessionOpenFlipbookStatus({
      sessionId: input.sessionId,
      status: "ready",
    }).catch(() => undefined)
    return []
  }

  await updateSessionOpenFlipbookStatus({
    sessionId: input.sessionId,
    status: "prefetching",
  }).catch(() => undefined)

  const createdJobs: LayerDemoJob[] = []
  for (const hotspot of selectedHotspots) {
    const latestSession = await readLayerDemoSession(input.sessionId)
    const latestParent = latestSession.nodes[parentNode.id]
    const latestHotspot = latestParent?.hotspots.find((item) => item.id === hotspot.id)
    if (!latestParent || !latestHotspot) continue
    const job = await createPrefetchDetailJob({
      userId: input.userId,
      sessionId: input.sessionId,
      parentNode: latestParent,
      hotspot: latestHotspot,
    })
    createdJobs.push(job)
    if (input.runImmediately !== false) {
      await runLayerDemoDrillJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: job.id,
        parentNodeId: latestParent.id,
        hotspotId: latestHotspot.id,
        childNodeId: job.targetNodeId ?? "",
        options: {
          generateTransition: shouldPrefetchTransitions,
          trackTransition: false,
          generateLoopVideo: shouldGenerateLoopForNode(latestSession, latestParent),
        },
      })
      session = await readLayerDemoSession(input.sessionId)
      if (
        settings.pregenerationDepth >= 3 &&
        latestParent.depth + 1 < 2 &&
        job.targetNodeId
      ) {
        await runLayerDemoFirstLayerPrefetch({
          userId: input.userId,
          sessionId: input.sessionId,
          parentNodeId: job.targetNodeId,
          limit: getPrefetchBatchSize(),
          runImmediately: input.runImmediately,
        }).catch(() => undefined)
      }
    } else {
      session = await readLayerDemoSession(input.sessionId)
    }
    await writeLayerDemoSession({
      ...session,
      openFlipbookStatus:
        createdJobs.length < selectedHotspots.length ? "partial_ready" : "ready",
    }).catch(() => undefined)
  }

  return createdJobs
}

export async function runLayerDemoRootJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  prompt: string
  rootNodeId: string
}) {
  let rootReadyAchieved = false
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progressWithPercent("image_generation", "正在生成插画并识别热点", 18),
    })
    const base = await runOpenFlipbookQueued({
      queue: "image",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_IMAGE_QUEUE_TIMEOUT_MS",
        360_000,
        30_000,
        900_000,
      ),
      task: () =>
        generateLayerDemoBasePage({
          prompt: input.prompt,
          pageId: input.rootNodeId,
        }),
    })

    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progressWithPercent("persisting", "根页已生成，正在保存页面", 88),
    }).catch(() => undefined)

    const baseRootNode = createRootNodeFromPage(base.basePage)
    await writeNodeToSession({
      sessionId: input.sessionId,
      node: baseRootNode,
    })
    rootReadyAchieved = true
    await updateSessionStatusSnapshot({
      sessionId: input.sessionId,
      patch: {
        rootReadyAt: nowIso(),
        pendingJobs: {},
        lastProgressMessage: "根页已可学习，正在继续补充精准描边和动效",
      },
    }).catch(() => undefined)
    await updateLayerDemoHistoryRootReady({
      sessionId: input.sessionId,
      rootNode: baseRootNode,
    }).catch(() => undefined)
    const latestSession = await readLayerDemoSession(input.sessionId)
    const loopJob = shouldGenerateLoopForNode(latestSession, baseRootNode)
      ? await queueLayerDemoMotionPlanJob({
          sessionId: input.sessionId,
          node: baseRootNode,
        })
      : null
    const rootPrefetchJob = await queueLayerDemoRootPrefetchJob({
      sessionId: input.sessionId,
      node: baseRootNode,
    })
    const rootReadyJob = await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: baseRootNode.id,
      progress: progressWithPercent("persisting", "根页面已生成，可开始学习", 100),
    })
    const rootBillingUserId = rootReadyJob
      ? jobBillingUserId(rootReadyJob, input.userId)
      : input.userId
    if (rootBillingUserId) {
      await chargeLayerDemoJobOnSuccess({
        userId: rootBillingUserId,
        sessionId: input.sessionId,
        jobId: input.jobId,
        jobType: "root_image",
        remark: `互动图解书首页：${input.prompt}`,
        insufficientMessage: "余额不足，生成图解书首页需要 8 credits",
      }).catch((error) => {
        console.warn("[layer-demo] root charge failed:", {
          sessionId: input.sessionId,
          jobId: input.jobId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    const prefetchPromise = runLayerDemoFirstLayerPrefetch({
      userId: input.userId,
      sessionId: input.sessionId,
      parentNodeId: baseRootNode.id,
    }).catch(() => undefined)

    const rootEnhancementJob = await queueLayerDemoRootEnhancementJob({
      sessionId: input.sessionId,
      node: baseRootNode,
    })
    await markSessionPartialReady({
      sessionId: input.sessionId,
      message: "根页已可学习，正在继续补充精准描边和动效",
      reason: "root_enhancement_running",
    }).catch(() => undefined)
    try {
      const enhancedPage = await enhanceLayerDemoPage({
        page: base.basePage,
        imageBuffer: base.imageResult.buffer,
        imageMediaType: base.imageResult.mediaType,
      })
      const enhancedRootNode = createRootNodeFromPage(enhancedPage)
      await writeNodeToSession({
        sessionId: input.sessionId,
        node: enhancedRootNode,
      })
      if (rootEnhancementJob) {
        await markLayerDemoJobReady({
          sessionId: input.sessionId,
          jobId: rootEnhancementJob.id,
          targetNodeId: enhancedRootNode.id,
          progress: progressWithPercent("persisting", "首页精准描边已完成", 100),
        }).catch(() => undefined)
      }
    } catch (error) {
      await markSessionPartialReady({
        sessionId: input.sessionId,
        message:
          error instanceof Error ? error.message : "增强根页写回失败，已保留基础根页",
        reason: "root_enhancement_failed",
        failedJobType: "root_hotspot_enhancement",
      }).catch(() => undefined)
      if (rootEnhancementJob) {
        await markLayerDemoJobFailed({
          sessionId: input.sessionId,
          jobId: rootEnhancementJob.id,
          code:
            error instanceof Error && error.message.includes("timeout")
              ? "root_hotspot_enhancement_timeout"
              : "root_hotspot_enhancement_failed",
          message:
            error instanceof Error ? error.message : "首页精准描边生成失败",
        }).catch(() => undefined)
      }
    }

    if (loopJob) {
      await runLayerDemoMotionPlanJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: loopJob.id,
        nodeId: baseRootNode.id,
      })
    }
    if (rootPrefetchJob && rootPrefetchJob.status === "queued") {
      await markLayerDemoJobRunning({
        sessionId: input.sessionId,
        jobId: rootPrefetchJob.id,
        progress: progressWithPercent("prefetch_generation", "首页预生成排队中", 40),
      }).catch(() => undefined)
    }
    await prefetchPromise
    if (rootPrefetchJob && rootPrefetchJob.status === "queued") {
      await markLayerDemoJobReady({
        sessionId: input.sessionId,
        jobId: rootPrefetchJob.id,
        targetNodeId: baseRootNode.id,
        progress: progressWithPercent("persisting", "首页预生成调度完成", 100),
      }).catch(() => undefined)
    }
    await syncLayerDemoHistoryFromSession({
      sessionId: input.sessionId,
    }).catch(() => undefined)
  } catch (error) {
    const response = exposeError(error)
    if (rootReadyAchieved) {
      await markSessionPartialReady({
        sessionId: input.sessionId,
        message: response.message,
        reason: "root_enhancement_failed",
        failedJobType: "root_hotspot_enhancement",
      }).catch(() => undefined)
      await syncLayerDemoHistoryFromSession({
        sessionId: input.sessionId,
      }).catch(() => undefined)
      return
    }
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code:
        response.message.includes("超时") || response.message.includes("timeout")
          ? "root_image_timeout"
          : "root_image_failed",
      message: response.message,
    }).catch(() => undefined)
    await markRootSessionFailed({
      sessionId: input.sessionId,
      rootNodeId: input.rootNodeId,
      message: response.message,
      failedJobType: "root_image",
      failedJobCode:
        response.message.includes("超时") || response.message.includes("timeout")
          ? "root_image_timeout"
          : "root_image_failed",
    })
    await refundLayerDemoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      remark: `互动图解书首页生成失败退回：${input.prompt}`,
    }).catch((refundError) => {
      console.warn("[layer-demo] root refund failed:", {
        sessionId: input.sessionId,
        jobId: input.jobId,
        error:
          refundError instanceof Error
            ? refundError.message
            : String(refundError),
      })
    })
    await markLayerDemoJobFailedUncharged({
      sessionId: input.sessionId,
      jobId: input.jobId,
      reason: response.message,
    }).catch(() => undefined)
    await updateLayerDemoHistoryFailed({
      sessionId: input.sessionId,
      message: response.message,
    }).catch(() => undefined)
  }
}

export async function createLayerDemoDrillAsync(input: {
  userId?: number
  sessionId: string
  parentNodeId: string
  hotspotId: string
  options?: LayerDemoDrillRequest["options"]
}): Promise<LayerDemoDrillResponse> {
  const session = await readLayerDemoSession(input.sessionId)
  const parentNode = session.nodes[input.parentNodeId]
  const hotspot = parentNode?.hotspots.find((item) => item.id === input.hotspotId)
  if (!parentNode || !hotspot) {
    throw new LayerDemoAsyncWorkflowError("hotspot not found", {
      status: 404,
      exposeMessage: "节点或热点不存在",
    })
  }
  if (!canDrillNode(parentNode, session.maxDepth)) {
    throw new LayerDemoAsyncWorkflowError("max depth reached", {
      status: 400,
      exposeMessage: "已经达到最大深入层级",
    })
  }
  const cachedChild = !input.options?.forceRegenerateChild
    ? findChildNodeByHotspot(session, parentNode.id, hotspot.id)
    : null
  if (cachedChild) {
    const cachedTransition = findTransitionByNodes(session, parentNode.id, cachedChild.id)
    const transitionJob =
      !cachedTransition &&
      input.options?.generateTransition !== false &&
      shouldGenerateTransitionOnClick(session)
        ? await ensureLayerDemoTransitionJob({
            userId: input.userId,
            sessionId: input.sessionId,
            parentNode,
            childNode: cachedChild,
            hotspot,
          })
        : null
    const latestSession = transitionJob
      ? await readLayerDemoSession(input.sessionId)
      : session
    return {
      session: latestSession,
      childNode: cachedChild,
      ...(cachedTransition ? { transition: cachedTransition } : {}),
      ...(transitionJob ? { job: transitionJob } : {}),
      ...(transitionJob
        ? {
            jobs: {
              transitionJobId: transitionJob.id,
            },
          }
        : {}),
      ready: true,
      cached: {
        childNode: true,
        transition: Boolean(cachedTransition),
        trackSet: false,
      },
    }
  }

  const existingDetailJob = !input.options?.forceRegenerateChild
    ? findDetailJobByHotspot({
        jobs: await readLayerDemoJobs(input.sessionId),
        parentNodeId: parentNode.id,
        hotspotId: hotspot.id,
      })
    : null
  if (existingDetailJob && queuedOrRunningJob(existingDetailJob)) {
    const job = existingDetailJob
    return {
      session,
      job,
      jobs: {
        childJobId: job.id,
      },
      ready: false,
      cached: {
        childNode: false,
        transition: false,
        trackSet: false,
      },
    }
  }
  const readyDetailJob =
    existingDetailJob && existingDetailJob.status === "ready"
      ? existingDetailJob
      : null
  const readyChild = readyDetailJob?.targetNodeId
    ? session.nodes[readyDetailJob.targetNodeId]
    : null
  if (readyChild?.imageUrl) {
    const cachedTransition = findTransitionByNodes(session, parentNode.id, readyChild.id)
    const transitionJob =
      !cachedTransition &&
      input.options?.generateTransition !== false &&
      shouldGenerateTransitionOnClick(session)
        ? await ensureLayerDemoTransitionJob({
            userId: input.userId,
            sessionId: input.sessionId,
            parentNode,
            childNode: readyChild,
            hotspot,
          })
        : null
    const latestSession = transitionJob
      ? await readLayerDemoSession(input.sessionId)
      : session
    return {
      session: latestSession,
      childNode: readyChild,
      ...(cachedTransition ? { transition: cachedTransition } : {}),
      ...(transitionJob ? { job: transitionJob } : {}),
      ...(transitionJob
        ? {
            jobs: {
              transitionJobId: transitionJob.id,
            },
          }
        : {}),
      ready: true,
      cached: {
        childNode: true,
        transition: Boolean(cachedTransition),
        trackSet: false,
      },
    }
  }

  const childNodeId = `ldn_${randomUUID()}`
  const jobs = await readLayerDemoJobs(input.sessionId)
  if (!hasBudgetForJob({ session, jobs, jobType: "detail_image" })) {
    await pauseSessionForBudget({
      sessionId: input.sessionId,
      message: "预算不足，已暂停生成细节页",
    })
    throw new LayerDemoAsyncWorkflowError("budget exceeded", {
      status: 402,
      exposeMessage: "预算不足，已暂停生成细节页",
    })
  }
  if (input.userId) {
    await assertLayerDemoCreditsAvailable({
      userId: input.userId,
      jobType: "detail_image",
      message: "余额不足，生成细节页需要 8 credits",
    })
  }
  const job = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: "detail_image",
    targetNodeId: childNodeId,
    targetHotspotId: hotspot.id,
    parentNodeId: parentNode.id,
    progress: progress("queued", "细节页排队中"),
  })
  try {
    if (input.userId) {
      await prepareLayerDemoJobBilling({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: job.id,
        jobType: "detail_image",
      })
    }
  } catch (error) {
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: job.id,
      code: "detail_billing_failed",
      message: error instanceof Error ? error.message : "细节页扣费失败",
    }).catch(() => undefined)
    throw error
  }
  await updateNodeHotspotDrillState({
    sessionId: input.sessionId,
    nodeId: parentNode.id,
    hotspotId: hotspot.id,
    drill: {
      childNodeId,
      state: "queued",
    },
  }).catch(() => undefined)
  const latestSession = await readLayerDemoSession(input.sessionId)
  return {
    session: latestSession,
    job,
    jobs: {
      childJobId: job.id,
    },
    childJobId: job.id,
    ready: false,
    cached: {
      childNode: false,
      transition: false,
      trackSet: false,
    },
  }
}

export async function runLayerDemoDrillJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  parentNodeId: string
  hotspotId: string
  childNodeId: string
  options?: LayerDemoDrillRequest["options"]
}) {
  let drillResult: Awaited<ReturnType<typeof generateDrilldownNode>> | null = null
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("image_generation", "正在生成细节页"),
    })
    await updateNodeHotspotDrillState({
      sessionId: input.sessionId,
      nodeId: input.parentNodeId,
      hotspotId: input.hotspotId,
      drill: {
        childNodeId: input.childNodeId,
        state: "generating_child",
      },
    }).catch(() => undefined)
    drillResult = await runOpenFlipbookQueued({
      queue: "image",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_DETAIL_QUEUE_TIMEOUT_MS",
        420_000,
        30_000,
        900_000,
      ),
      task: () =>
        generateDrilldownNode({
          sessionId: input.sessionId,
          parentNodeId: input.parentNodeId,
          hotspotId: input.hotspotId,
          pageId: input.childNodeId,
          forceRegenerate: Boolean(input.options?.forceRegenerateChild),
        }),
    })
    const detailReadyJob = await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: drillResult.childNode.id,
      progress: progress("persisting", "细节页已生成"),
    })
    const detailBillingUserId = detailReadyJob
      ? jobBillingUserId(detailReadyJob, input.userId)
      : input.userId
    if (detailBillingUserId) {
      await chargeLayerDemoJobOnSuccess({
        userId: detailBillingUserId,
        sessionId: input.sessionId,
        jobId: input.jobId,
        jobType: "detail_image",
        remark: `互动图解书细节页：${drillResult.parentNode.title} / ${drillResult.hotspot.label}`,
        insufficientMessage: "余额不足，生成细节页需要 8 credits",
      }).catch((error) => {
        console.warn("[layer-demo] detail charge failed:", {
          sessionId: input.sessionId,
          jobId: input.jobId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    const latestSession = await readLayerDemoSession(input.sessionId)
    const loopJob =
      input.options?.generateLoopVideo === false ||
      !shouldGenerateLoopForNode(latestSession, drillResult.childNode)
        ? null
        : await queueLayerDemoMotionPlanJob({
            sessionId: input.sessionId,
            node: drillResult.childNode,
            dependsOn: [input.jobId],
          }).catch((loopError) => {
            console.warn("[layer-demo] loop job create skipped:", {
              sessionId: input.sessionId,
              nodeId: drillResult?.childNode.id,
              error:
                loopError instanceof Error
                  ? loopError.message
                  : String(loopError),
            })
            return null
          })
    let transitionJob: LayerDemoJob | null = null
    if (
      input.options?.generateTransition !== false &&
      shouldGenerateTransitionOnClick(latestSession)
    ) {
      try {
        transitionJob = await ensureLayerDemoTransitionJob({
          userId: input.userId,
          sessionId: input.sessionId,
          parentNode: drillResult.parentNode,
          childNode: drillResult.childNode,
          hotspot: drillResult.hotspot,
        })
      } catch (transitionError) {
        if (transitionJob) {
          await markLayerDemoJobFailed({
            sessionId: input.sessionId,
            jobId: transitionJob.id,
            code: "transition_billing_failed",
            message:
              transitionError instanceof Error
                ? transitionError.message
                : "转场任务创建失败",
          }).catch(() => undefined)
        }
        await updateNodeHotspotDrillState({
          sessionId: input.sessionId,
          nodeId: drillResult.parentNode.id,
          hotspotId: drillResult.hotspot.id,
          drill: {
            childNodeId: drillResult.childNode.id,
            state: "ready",
            error:
              transitionError instanceof Error
                ? transitionError.message
                : "转场任务创建失败",
          },
        }).catch(() => undefined)
        transitionJob = null
      }
    }
    await syncLayerDemoHistoryFromSession({
      sessionId: input.sessionId,
    }).catch(() => undefined)
    if (transitionJob) {
      await runLayerDemoTransitionJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: transitionJob.id,
        parentNodeId: drillResult.parentNode.id,
        childNodeId: drillResult.childNode.id,
        hotspotId: drillResult.hotspot.id,
        options: input.options,
      })
    }
    if (loopJob) {
      await runLayerDemoMotionPlanJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: loopJob.id,
        nodeId: drillResult.childNode.id,
      })
    }
  } catch (error) {
    const response = exposeError(error, "进入细节失败，请稍后重试")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "detail_image_failed",
      message: response.message,
    }).catch(() => undefined)
    await updateNodeHotspotDrillState({
      sessionId: input.sessionId,
      nodeId: input.parentNodeId,
      hotspotId: input.hotspotId,
      drill: {
        childNodeId: input.childNodeId,
        state: "failed",
        error: response.message,
      },
    }).catch(() => undefined)
    await refundLayerDemoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      remark: `互动图解书细节页生成失败退回：${input.hotspotId}`,
    }).catch((refundError) => {
      console.warn("[layer-demo] detail refund failed:", {
        sessionId: input.sessionId,
        jobId: input.jobId,
        error:
          refundError instanceof Error
            ? refundError.message
            : String(refundError),
      })
    })
    await markLayerDemoJobFailedUncharged({
      sessionId: input.sessionId,
      jobId: input.jobId,
      reason: response.message,
    }).catch(() => undefined)
  }
  return drillResult
}

export async function runLayerDemoTransitionJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  parentNodeId: string
  childNodeId: string
  hotspotId: string
  options?: LayerDemoDrillRequest["options"]
}) {
  let transition: LayerDemoTransition | null = null
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("transition_generation", "正在生成转场动画"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const parentNode = session.nodes[input.parentNodeId]
    const childNode = session.nodes[input.childNodeId]
    const hotspot = parentNode?.hotspots.find((item) => item.id === input.hotspotId)
    if (!parentNode || !childNode || !hotspot) {
      throw new LayerDemoAsyncWorkflowError("transition source not found", {
        status: 404,
        exposeMessage: "转场节点不存在",
      })
    }
    const result = await runOpenFlipbookQueued({
      queue: "video",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_TRANSITION_QUEUE_TIMEOUT_MS",
        900_000,
        60_000,
        1_800_000,
      ),
      task: () =>
        generateTransition({
          sessionId: input.sessionId,
          parentNode,
          childNode,
          hotspot,
          forceRegenerate: Boolean(input.options?.forceRegenerateTransition),
        }),
    })
    transition = result.transition
    await updateNodeHotspotDrillState({
      sessionId: input.sessionId,
      nodeId: parentNode.id,
      hotspotId: hotspot.id,
      drill: {
        childNodeId: childNode.id,
        transitionId: transition.id,
        state: "ready",
      },
    }).catch(() => undefined)
    let trackJob: LayerDemoJob | null = null
    if (input.options?.trackTransition !== false) {
      trackJob = await createLayerDemoJob({
        sessionId: input.sessionId,
        type: "track_video",
        ...enhancementJobDefaults("transition"),
        attemptGroup: transition.id,
        targetNodeId: childNode.id,
        targetHotspotId: hotspot.id,
        targetTransitionId: transition.id,
        parentNodeId: parentNode.id,
        dependsOn: [input.jobId],
        progress: progress("queued", "动画轮廓追踪排队中"),
      })
    }
    const transitionReadyJob = await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetTransitionId: transition.id,
      progress: progress("persisting", "转场动画已生成"),
    })
    const transitionBillingUserId = transitionReadyJob
      ? jobBillingUserId(transitionReadyJob, input.userId)
      : input.userId
    if (transitionBillingUserId) {
      await chargeLayerDemoJobOnSuccess({
        userId: transitionBillingUserId,
        sessionId: input.sessionId,
        jobId: input.jobId,
        jobType: "transition_video",
        remark: `互动图解书转场视频：${parentNode.title} -> ${childNode.title}`,
        insufficientMessage: "余额不足，生成转场视频需要 50 credits",
      }).catch((error) => {
        console.warn("[layer-demo] transition charge failed:", {
          sessionId: input.sessionId,
          jobId: input.jobId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    await syncLayerDemoHistoryFromSession({
      sessionId: input.sessionId,
    }).catch(() => undefined)
    if (trackJob) {
      await runLayerDemoTrackJob({
        sessionId: input.sessionId,
        jobId: trackJob.id,
        parentNodeId: parentNode.id,
        childNodeId: childNode.id,
        hotspotId: hotspot.id,
        transitionId: transition.id,
        options: input.options,
      })
    }
  } catch (error) {
    const response = exposeError(error, "转场生成失败")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "transition_video_failed",
      message: response.message,
    }).catch(() => undefined)
    await refundLayerDemoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      remark: `互动图解书转场视频生成失败退回：${input.hotspotId}`,
    }).catch((refundError) => {
      console.warn("[layer-demo] transition refund failed:", {
        sessionId: input.sessionId,
        jobId: input.jobId,
        error:
          refundError instanceof Error
            ? refundError.message
            : String(refundError),
      })
    })
    await markLayerDemoJobFailedUncharged({
      sessionId: input.sessionId,
      jobId: input.jobId,
      reason: response.message,
    }).catch(() => undefined)
    const session = await readLayerDemoSession(input.sessionId).catch(() => null)
    const parentNode = session?.nodes[input.parentNodeId]
    const childNode = session?.nodes[input.childNodeId]
    const hotspot = parentNode?.hotspots.find((item) => item.id === input.hotspotId)
    if (parentNode && childNode && hotspot) {
      await updateNodeHotspotDrillState({
        sessionId: input.sessionId,
        nodeId: parentNode.id,
        hotspotId: hotspot.id,
        drill: {
          childNodeId: childNode.id,
          state: "ready",
          error: response.message,
        },
      }).catch(() => undefined)
    }
  }
  return transition
}

export async function runLayerDemoLoopVideoJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  nodeId: string
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("loop_video_generation", "正在生成页面内循环动画"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const node = session.nodes[input.nodeId]
    if (!node?.imageUrl) {
      throw new LayerDemoAsyncWorkflowError("loop source node not found", {
        status: 404,
        exposeMessage: "循环动画素材不存在",
      })
    }
    await runOpenFlipbookQueued({
      queue: "video",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_LOOP_VIDEO_TIMEOUT_MS",
        900_000,
        60_000,
        1_800_000,
      ),
      task: () =>
        generateLayerDemoNodeLoopVideo({
          sessionId: input.sessionId,
          node,
          motionPlan: node.motionPlan,
          tailImageUrl: node.loopTailImageUrl,
        }),
    })
    const latestSession = await readLayerDemoSession(input.sessionId)
    const latestNode = latestSession.nodes[input.nodeId] ?? node
    const trackJob = await queueLayerDemoLoopTrackJob({
      sessionId: input.sessionId,
      node: latestNode,
      dependsOn: [input.jobId],
    })
    const loopReadyJob = await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: node.id,
      progress: progress("persisting", "页面循环动画已生成"),
    })
    const loopBillingUserId = loopReadyJob
      ? jobBillingUserId(loopReadyJob, input.userId)
      : input.userId
    if (loopBillingUserId) {
      await chargeLayerDemoJobOnSuccess({
        userId: loopBillingUserId,
        sessionId: input.sessionId,
        jobId: input.jobId,
        jobType: "loop_video",
        remark: `互动图解书页面动画：${node.title}`,
        insufficientMessage: "余额不足，生成页面动画需要 50 credits",
      }).catch((error) => {
        console.warn("[layer-demo] loop video charge failed:", {
          sessionId: input.sessionId,
          jobId: input.jobId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    if (trackJob) {
      await runLayerDemoLoopTrackJob({
        sessionId: input.sessionId,
        jobId: trackJob.id,
        nodeId: node.id,
      })
    }
  } catch (error) {
    const response = exposeError(error, "页面循环动画生成失败")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "loop_video_failed",
      message: response.message,
    }).catch(() => undefined)
    await refundLayerDemoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      remark: `互动图解书页面动画生成失败退回：${input.nodeId}`,
    }).catch((refundError) => {
      console.warn("[layer-demo] loop video refund failed:", {
        sessionId: input.sessionId,
        jobId: input.jobId,
        error:
          refundError instanceof Error
            ? refundError.message
            : String(refundError),
      })
    })
    await markLayerDemoJobFailedUncharged({
      sessionId: input.sessionId,
      jobId: input.jobId,
      reason: response.message,
    }).catch(() => undefined)
    const session = await readLayerDemoSession(input.sessionId).catch(() => null)
    const node = session?.nodes[input.nodeId]
    if (!session || !node) return null
    await writeNodeToSession({
      sessionId: input.sessionId,
      node: {
        ...node,
        diagnostics: {
          ...node.diagnostics,
          warnings: [
            ...node.diagnostics.warnings.filter(
              (warning) => warning !== "loop_video_queued",
            ),
            `loop_video_failed:${response.message.slice(0, 120)}`,
          ],
        },
      },
    }).catch(() => undefined)
  }
  return null
}

export async function runLayerDemoMotionPlanJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  nodeId: string
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("motion_planning", "正在规划页面内动效"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const node = session.nodes[input.nodeId]
    if (!node?.imageUrl) {
      throw new LayerDemoAsyncWorkflowError("motion source node not found", {
        status: 404,
        exposeMessage: "页面动效素材不存在",
      })
    }
    const result = await createLayerDemoNodeMotionPlan({
      sessionId: input.sessionId,
      node,
    })
    const tailJob = await queueLayerDemoLoopTailJob({
      sessionId: input.sessionId,
      node: result.node,
      dependsOn: [input.jobId],
    })
    await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: node.id,
      progress: progress("persisting", "页面动效规划已完成"),
    })
    if (tailJob) {
      await runLayerDemoLoopTailJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: tailJob.id,
        nodeId: node.id,
      })
    }
  } catch (error) {
    const response = exposeError(error, "页面动效规划失败")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "motion_plan_failed",
      message: response.message,
    }).catch(() => undefined)
    await appendNodeWarning({
      sessionId: input.sessionId,
      nodeId: input.nodeId,
      warning: `motion_plan_failed:${response.message.slice(0, 120)}`,
    })
  }
}

export async function runLayerDemoLoopTailJob(input: {
  userId?: number
  sessionId: string
  jobId: string
  nodeId: string
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("loop_tail_generation", "正在生成页面循环尾帧"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const node = session.nodes[input.nodeId]
    if (!node?.imageUrl) {
      throw new LayerDemoAsyncWorkflowError("loop tail source node not found", {
        status: 404,
        exposeMessage: "页面尾帧素材不存在",
      })
    }
    const result = await runOpenFlipbookQueued({
      queue: "image",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_LOOP_TAIL_TIMEOUT_MS",
        420_000,
        30_000,
        900_000,
      ),
      task: () =>
        generateLayerDemoLoopTailImage({
          sessionId: input.sessionId,
          node,
          motionPlan: node.motionPlan,
        }),
    })
    const videoJob = await queueLayerDemoLoopVideoJob({
      userId: input.userId,
      sessionId: input.sessionId,
      node: result.node,
      dependsOn: [input.jobId],
    })
    await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: node.id,
      progress: progress("persisting", "页面循环尾帧已生成"),
    })
    if (videoJob) {
      await runLayerDemoLoopVideoJob({
        userId: input.userId,
        sessionId: input.sessionId,
        jobId: videoJob.id,
        nodeId: node.id,
      })
    }
  } catch (error) {
    const response = exposeError(error, "页面循环尾帧生成失败")
    const failedJob = await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "loop_tail_image_failed",
      message: response.message,
    }).catch(() => undefined)
    await appendNodeWarning({
      sessionId: input.sessionId,
      nodeId: input.nodeId,
      warning: `loop_tail_failed:${response.message.slice(0, 120)}`,
    })
    if (failedJob) {
      const retryJob = await retryLayerDemoLoopJob({
        sessionId: input.sessionId,
        failedJob,
        type: "loop_tail_image",
        message: "页面尾帧重新生成中",
      })
      if (retryJob) {
        await runLayerDemoLoopTailJob({
          sessionId: input.sessionId,
          jobId: retryJob.id,
          nodeId: input.nodeId,
        })
      }
    }
  }
}

export async function runLayerDemoLoopTrackJob(input: {
  sessionId: string
  jobId: string
  nodeId: string
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("track_generation", "正在追踪页面内对象"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const node = session.nodes[input.nodeId]
    if (!node?.imageUrl) {
      throw new LayerDemoAsyncWorkflowError("loop track source node not found", {
        status: 404,
        exposeMessage: "页面追踪素材不存在",
      })
    }
    const result = await runOpenFlipbookQueued({
      queue: "cpu",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_LOOP_TRACK_TIMEOUT_MS",
        240_000,
        30_000,
        900_000,
      ),
      task: () =>
        trackLayerDemoNodeLoop({
          sessionId: input.sessionId,
          node,
          motionPlan: node.motionPlan,
        }),
    })
    const qualityJob = await queueLayerDemoLoopQualityJob({
      sessionId: input.sessionId,
      node: result.node,
      dependsOn: [input.jobId],
    })
    await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: node.id,
      progress: progress("persisting", "页面对象追踪已完成"),
    })
    if (qualityJob) {
      await runLayerDemoLoopQualityJob({
        sessionId: input.sessionId,
        jobId: qualityJob.id,
        nodeId: node.id,
      })
    }
  } catch (error) {
    const response = exposeError(error, "页面对象追踪失败")
    const failedJob = await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "loop_track_failed",
      message: response.message,
    }).catch(() => undefined)
    await appendNodeWarning({
      sessionId: input.sessionId,
      nodeId: input.nodeId,
      warning: `loop_track_failed:${response.message.slice(0, 120)}`,
    })
    if (failedJob) {
      const retryJob = await retryLayerDemoLoopJob({
        sessionId: input.sessionId,
        failedJob,
        type: "loop_track",
        message: "页面对象追踪重新执行中",
      })
      if (retryJob) {
        await runLayerDemoLoopTrackJob({
          sessionId: input.sessionId,
          jobId: retryJob.id,
          nodeId: input.nodeId,
        })
      }
    }
  }
}

export async function runLayerDemoLoopQualityJob(input: {
  sessionId: string
  jobId: string
  nodeId: string
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("quality_check", "正在检查页面动效质量"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const node = session.nodes[input.nodeId]
    if (!node?.imageUrl) {
      throw new LayerDemoAsyncWorkflowError("loop quality source node not found", {
        status: 404,
        exposeMessage: "页面质量检查素材不存在",
      })
    }
    const result = await judgeLayerDemoLoopQuality({
      sessionId: input.sessionId,
      node,
      motionPlan: node.motionPlan,
      loopTrackSet: node.loopTrackSet,
    })
    const acceptance = await judgeLayerDemoNodeAcceptance({
      sessionId: input.sessionId,
      node: result.node,
    })
    await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetNodeId: acceptance.node.id,
      progress: progress("persisting", "页面动效质量检查已完成"),
    })
    if (!result.loopQuality.accepted) {
      const currentJob = await readLayerDemoJob({
        sessionId: input.sessionId,
        jobId: input.jobId,
      })
      if (currentJob && currentJob.retryCount < layerDemoLoopRetryLimit()) {
        const retryType =
          result.loopQuality.fallback === "retry_track"
            ? "loop_track"
            : result.loopQuality.fallback === "retry_tail"
              ? "loop_tail_image"
              : result.loopQuality.fallback === "retry_video"
                ? "loop_video"
                : null
        if (retryType) {
        const retryJob = await createLayerDemoJob({
            sessionId: input.sessionId,
            type: retryType,
            targetNodeId: node.id,
            retryCount: currentJob.retryCount + 1,
            dependsOn: [input.jobId],
            progress: progress(
              "queued",
              retryType === "loop_track"
                ? "页面对象追踪重新执行中"
                : retryType === "loop_tail_image"
                  ? "页面尾帧重新生成中"
                  : "页面循环动画重新生成中",
            ),
          })
          if (retryType === "loop_track") {
            await runLayerDemoLoopTrackJob({
              sessionId: input.sessionId,
              jobId: retryJob.id,
              nodeId: node.id,
            })
          } else if (retryType === "loop_tail_image") {
            await runLayerDemoLoopTailJob({
              sessionId: input.sessionId,
              jobId: retryJob.id,
              nodeId: node.id,
            })
          } else {
            await runLayerDemoLoopVideoJob({
              sessionId: input.sessionId,
              jobId: retryJob.id,
              nodeId: node.id,
            })
          }
        }
      }
    }
  } catch (error) {
    const response = exposeError(error, "页面动效质量检查失败")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "loop_quality_failed",
      message: response.message,
    }).catch(() => undefined)
    await appendNodeWarning({
      sessionId: input.sessionId,
      nodeId: input.nodeId,
      warning: `loop_quality_failed:${response.message.slice(0, 120)}`,
    })
  }
}

export async function runLayerDemoTrackJob(input: {
  sessionId: string
  jobId: string
  parentNodeId: string
  childNodeId: string
  hotspotId: string
  transitionId: string
  options?: LayerDemoDrillRequest["options"]
}) {
  try {
    await markLayerDemoJobRunning({
      sessionId: input.sessionId,
      jobId: input.jobId,
      progress: progress("track_generation", "正在追踪动画轮廓"),
    })
    const session = await readLayerDemoSession(input.sessionId)
    const parentNode = session.nodes[input.parentNodeId]
    const childNode = session.nodes[input.childNodeId]
    const hotspot = parentNode?.hotspots.find((item) => item.id === input.hotspotId)
    const transition = session.transitions[input.transitionId]
    if (!parentNode || !childNode || !hotspot || !transition) {
      throw new LayerDemoAsyncWorkflowError("track source not found", {
        status: 404,
        exposeMessage: "追踪素材不存在",
      })
    }
    await updateNodeHotspotDrillState({
      sessionId: input.sessionId,
      nodeId: parentNode.id,
      hotspotId: hotspot.id,
      drill: {
        childNodeId: childNode.id,
        transitionId: transition.id,
        state: "tracking_transition",
      },
    }).catch(() => undefined)
    await runOpenFlipbookQueued({
      queue: "cpu",
      timeoutMs: readEnvInteger(
        "LAYER_DEMO_TRACK_QUEUE_TIMEOUT_MS",
        240_000,
        30_000,
        900_000,
      ),
      task: () =>
        trackTransition({
          sessionId: input.sessionId,
          transition,
          parentNode,
          childNode,
          hotspot,
          forceRegenerate: Boolean(input.options?.forceRegenerateTrack),
        }),
    })
    await markLayerDemoJobReady({
      sessionId: input.sessionId,
      jobId: input.jobId,
      targetTransitionId: transition.id,
      progress: progress("persisting", "动画轮廓已生成"),
    })
    await updateNodeHotspotDrillState({
      sessionId: input.sessionId,
      nodeId: parentNode.id,
      hotspotId: hotspot.id,
      drill: {
        childNodeId: childNode.id,
        transitionId: transition.id,
        state: "ready",
      },
    }).catch(() => undefined)
  } catch (error) {
    const response = exposeError(error, "动画轮廓追踪失败")
    await markLayerDemoJobFailed({
      sessionId: input.sessionId,
      jobId: input.jobId,
      code: "track_video_failed",
      message: response.message,
    }).catch(() => undefined)
    const session = await readLayerDemoSession(input.sessionId).catch(() => null)
    const parentNode = session?.nodes[input.parentNodeId]
    const childNode = session?.nodes[input.childNodeId]
    const transition = session?.transitions[input.transitionId]
    if (parentNode && childNode && transition) {
      await updateNodeHotspotDrillState({
        sessionId: input.sessionId,
        nodeId: parentNode.id,
        hotspotId: input.hotspotId,
        drill: {
          childNodeId: childNode.id,
          transitionId: transition.id,
          state: "ready",
          error: response.message,
        },
      }).catch(() => undefined)
    }
  }
}

export async function runLayerDemoJob(input: {
  sessionId: string
  jobId: string
}) {
  const job = await readLayerDemoJob(input)
  if (!job) {
    throw new LayerDemoAsyncWorkflowError("job not found", {
      status: 404,
      exposeMessage: "任务不存在",
    })
  }
  if (job.type === "motion_plan" && job.targetNodeId) {
    return runLayerDemoMotionPlanJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      nodeId: job.targetNodeId,
    })
  }
  if (job.type === "loop_tail_image" && job.targetNodeId) {
    return runLayerDemoLoopTailJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      nodeId: job.targetNodeId,
    })
  }
  if (job.type === "loop_video" && job.targetNodeId) {
    return runLayerDemoLoopVideoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      nodeId: job.targetNodeId,
    })
  }
  if (job.type === "loop_track" && job.targetNodeId) {
    return runLayerDemoLoopTrackJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      nodeId: job.targetNodeId,
    })
  }
  if (job.type === "loop_quality" && job.targetNodeId) {
    return runLayerDemoLoopQualityJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      nodeId: job.targetNodeId,
    })
  }
  if (job.type === "root_prefetch" && job.targetNodeId) {
    return runLayerDemoFirstLayerPrefetch({
      sessionId: input.sessionId,
      parentNodeId: job.targetNodeId,
    })
  }
  if (job.type === "root_hotspot_enhancement") {
    return null
  }
  if (
    job.type === "detail_image" &&
    job.parentNodeId &&
    job.targetHotspotId &&
    job.targetNodeId
  ) {
    const session = await readLayerDemoSession(input.sessionId)
    return runLayerDemoDrillJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      parentNodeId: job.parentNodeId,
      hotspotId: job.targetHotspotId,
      childNodeId: job.targetNodeId,
      options: {
        generateTransition: shouldPrefetchTransition(session),
        trackTransition: false,
      },
    })
  }
  if (
    job.type === "transition_video" &&
    job.parentNodeId &&
    job.targetHotspotId &&
    job.targetNodeId
  ) {
    return runLayerDemoTransitionJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      parentNodeId: job.parentNodeId,
      childNodeId: job.targetNodeId,
      hotspotId: job.targetHotspotId,
      options: {
        generateTransition: true,
        trackTransition: true,
      },
    })
  }
  throw new LayerDemoAsyncWorkflowError("job type requires explicit runner", {
    status: 400,
    exposeMessage: "该任务需要专用执行参数",
  })
}

export async function getLayerDemoJobStatus(input: {
  sessionId: string
  jobId: string
}): Promise<LayerDemoTaskStatusResponse> {
  const [session, job, jobs] = await Promise.all([
    readLayerDemoSession(input.sessionId),
    readLayerDemoJob(input),
    readLayerDemoJobs(input.sessionId),
  ])
  if (!job) {
    throw new LayerDemoAsyncWorkflowError("job not found", {
      status: 404,
      exposeMessage: "任务不存在",
    })
  }
  const node = job.targetNodeId ? session.nodes[job.targetNodeId] : undefined
  const nodeReady = Boolean(node?.imageUrl)
  const transition = job.targetTransitionId
    ? session.transitions[job.targetTransitionId]
    : undefined
  const recoveredTransition =
    transition ??
    (job.type === "transition_video" && job.targetNodeId
      ? Object.values(session.transitions).find(
          (item) => item.toNodeId === job.targetNodeId && item.status === "ready",
        )
      : undefined)
  const trackSet = recoveredTransition
    ? session.tracks[recoveredTransition.id]
    : undefined
  const enhancementSummary = summarizeLayerDemoEnhancementJobs(jobs)
  const retryableFailedJobs = listRetryableFailedJobs(jobs)
  const loopChainNext =
    job.targetNodeId && job.type === "root_image"
      ? findJobByType({ jobs, type: "motion_plan", targetNodeId: job.targetNodeId })
      : job.targetNodeId && job.type === "motion_plan"
        ? findJobByType({
            jobs,
            type: "loop_tail_image",
            targetNodeId: job.targetNodeId,
          })
        : job.targetNodeId && job.type === "loop_tail_image"
          ? findJobByType({ jobs, type: "loop_video", targetNodeId: job.targetNodeId })
          : job.targetNodeId && job.type === "loop_video"
            ? findJobByType({ jobs, type: "loop_track", targetNodeId: job.targetNodeId })
            : job.targetNodeId && job.type === "loop_track"
              ? findJobByType({
                  jobs,
                  type: "loop_quality",
                  targetNodeId: job.targetNodeId,
                })
              : null
  const nextJob =
    loopChainNext ??
    (job.type === "detail_image" && job.targetNodeId
      ? findJobByType({
          jobs,
          type: "transition_video",
          targetNodeId: job.targetNodeId,
        }) ??
        findJobByType({
          jobs,
          type: "motion_plan",
          targetNodeId: job.targetNodeId,
        }) ??
        undefined
      : job.type === "transition_video" && recoveredTransition
        ? findJobByType({
            jobs,
            type: "track_video",
            targetTransitionId: recoveredTransition.id,
          }) ?? undefined
        : undefined)
  const primaryProgress = rootPrimaryProgress({
    status:
      job.status === "queued" || job.status === "running" || job.status === "ready"
        ? job.status
        : "failed",
    stage: job.progress?.stage,
    session,
    job,
  })
  const secondaryProgress = buildEnhancementSecondaryProgress({
    session,
    summary: enhancementSummary,
  })
  return {
    ...(nodeReady || job.status === "failed" || job.status === "skipped"
      ? { session }
      : {}),
    job,
    jobs,
    budget: getLayerDemoBudgetSnapshot({
      session,
      jobs,
    }),
    enhancementSummary,
    retryableFailedJobs,
    ...(nodeReady ? { node } : {}),
    ...(recoveredTransition ? { transition: recoveredTransition } : {}),
    ...(trackSet ? { trackSet } : {}),
    ...(node?.loopTrackSet ? { loopTrackSet: node.loopTrackSet } : {}),
    ...(nextJob ? { nextJob } : {}),
    ui: {
      primaryProgress,
      ...(secondaryProgress ? { secondaryProgress } : {}),
    },
    ready: job.status === "ready" || job.status === "failed" || job.status === "skipped",
  }
}

export async function retryLayerDemoJob(input: {
  sessionId: string
  jobId: string
}) {
  const session = await readLayerDemoSession(input.sessionId)
  const jobs = await readLayerDemoJobs(input.sessionId)
  const job = jobs[input.jobId]
  if (!job) {
    throw new LayerDemoAsyncWorkflowError("job not found", {
      status: 404,
      exposeMessage: "任务不存在",
    })
  }
  if (job.status === "running" || job.status === "queued") {
    throw new LayerDemoAsyncWorkflowError("job still active", {
      status: 400,
      exposeMessage: "任务仍在处理中，暂时不能重试",
    })
  }
  if (job.retryable === false) {
    throw new LayerDemoAsyncWorkflowError("job not retryable", {
      status: 400,
      exposeMessage: "该任务不支持重试",
    })
  }
  const rootNodeReady = Boolean(session.nodes[session.rootNodeId]?.imageUrl)
  if (job.type === "root_image" && rootNodeReady) {
    throw new LayerDemoAsyncWorkflowError("root already ready", {
      status: 400,
      exposeMessage: "根页已经可学习，不能再按根页失败重试",
    })
  }
  if (job.type !== "root_image" && !rootNodeReady) {
    throw new LayerDemoAsyncWorkflowError("root not ready for enhancement retry", {
      status: 400,
      exposeMessage: "根页尚未可学习，当前只能重试根页主任务",
    })
  }
  const retryJob = await createLayerDemoJob({
    sessionId: input.sessionId,
    type: job.type,
    blocking: job.blocking,
    retryable: job.retryable,
    retryOfJobId: job.id,
    attemptGroup: retryAttemptGroup(job),
    resultScope: job.resultScope,
    targetNodeId: job.targetNodeId,
    targetHotspotId: job.targetHotspotId,
    targetTransitionId: job.targetTransitionId,
    parentNodeId: job.parentNodeId,
    dependsOn: [job.id],
    retryCount: job.retryCount + 1,
    progress: progress("queued", job.progress?.message ?? "任务重新排队中"),
  })
  await updateSessionStatusSnapshot({
    sessionId: input.sessionId,
    patch: {
      lastProgressMessage: "失败任务已重新排队",
    },
  }).catch(() => undefined)
  return {
    session,
    sourceJobId: job.id,
    retryJobId: retryJob.id,
    job: retryJob,
  }
}

export function toLayerDemoAsyncWorkflowErrorResponse(error: unknown) {
  if (error instanceof LayerDemoAsyncWorkflowError) {
    return {
      message: error.exposeMessage,
      status: error.status,
    }
  }
  return exposeError(error)
}
