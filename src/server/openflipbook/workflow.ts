import "server-only"

import { randomUUID } from "node:crypto"

import { after } from "next/server"

import {
  generateLayerDemoPage,
  toLayerDemoErrorResponse,
} from "@/src/server/services/layer-demo-service"
import {
  createLayerDemoSession,
  createRootNodeFromPage,
  findTransitionByNodes,
  readLayerDemoSession,
  toLayerDemoSessionErrorResponse,
  updateNodeHotspotDrillState,
} from "@/src/server/services/layer-demo-session-service"
import {
  generateDrilldownNode,
  toLayerDemoDrilldownErrorResponse,
} from "@/src/server/services/layer-demo-drilldown-service"
import { trackTransition } from "@/src/server/services/layer-demo-video-track-service"
import { toOpenFlipbookNode, toOpenFlipbookSession, toOpenFlipbookTransition } from "@/src/server/openflipbook/adapter"
import {
  createOpenFlipbookJob,
  markOpenFlipbookJobFailed,
  markOpenFlipbookJobReady,
  markOpenFlipbookJobRunning,
  readOpenFlipbookJob,
  readOpenFlipbookJobs,
  updateOpenFlipbookJob,
} from "@/src/server/openflipbook/job-store"
import { readOpenFlipbookSession } from "@/src/server/openflipbook/session-store"
import { writeOpenFlipbookLayerSession } from "@/src/server/openflipbook/session-store"
import { createOpenFlipbookTransition } from "@/src/server/openflipbook/transition-service"
import { generateOpenFlipbookNodeLoopVideo } from "@/src/server/openflipbook/loop-video-service"
import {
  buildOpenFlipbookHotspotPrompt,
  buildOpenFlipbookDetailImagePrompt,
  buildOpenFlipbookRootImagePrompt,
  buildOpenFlipbookTransitionPrompt,
} from "@/src/server/openflipbook/prompts"
import { createOpenFlipbookPromptPlan } from "@/src/server/openflipbook/prompt-framework"
import { createOpenFlipbookPromptCacheKey } from "@/src/server/openflipbook/prompt-framework"
import {
  openFlipbookNodeCutoutDirectorySegments,
  openFlipbookNodeDirectorySegments,
  openFlipbookNodeMaskDirectorySegments,
  openFlipbookNodeMetadataDirectorySegments,
  openFlipbookTransitionDirectorySegments,
} from "@/src/server/openflipbook/asset-paths"
import { runOpenFlipbookQueued } from "@/src/server/openflipbook/local-queue"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
  LayerDemoPage,
} from "@/types/layer-demo"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookDrillRequest,
  OpenFlipbookIntentPlan,
  OpenFlipbookJob,
  OpenFlipbookTransition,
  OpenFlipbookVideoTrackSet,
  OpenFlipbookSessionCreateRequest,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

export class OpenFlipbookWorkflowError extends Error {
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
    this.name = "OpenFlipbookWorkflowError"
    this.status = options?.status ?? 500
    this.exposeMessage = options?.exposeMessage ?? message
  }
}

function toExposeError(error: unknown) {
  return (
    toLayerDemoDrilldownErrorResponse(error) ??
    toLayerDemoSessionErrorResponse(error) ??
    toLayerDemoErrorResponse(error)
  )
}

function clampPrompt(value: unknown) {
  const prompt = typeof value === "string" ? value.normalize("NFKC").trim() : ""
  if (!prompt) {
    throw new OpenFlipbookWorkflowError("missing prompt", {
      status: 400,
      exposeMessage: "请输入场景或主题",
    })
  }
  if (prompt.length > 120) {
    throw new OpenFlipbookWorkflowError("prompt too long", {
      status: 400,
      exposeMessage: "主题最多 120 个字符",
    })
  }
  return prompt
}

function clampPositiveInteger(value: unknown, fallback: number, min: number, max: number) {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : Number.NaN
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, Math.floor(parsed)))
}

function readEnvInteger(name: string, fallback: number, min: number, max: number) {
  return clampPositiveInteger(process.env[name], fallback, min, max)
}

function canGenerateChild(input: {
  nodeDepth: number
  maxDepth: number
}) {
  return input.nodeDepth + 1 < input.maxDepth
}

function enrichHotspotForOpenFlipbook(
  hotspot: LayerDemoHotspot,
  intentPlan: OpenFlipbookIntentPlan,
): LayerDemoHotspot {
  const category = hotspot.category || "detail"
  const overlay = hotspot.learningOverlay ?? {
    zhName: hotspot.zhLabel,
    enName: hotspot.label,
    category,
    pronunciationText: hotspot.pronunciationText || hotspot.label,
    simpleEnglishSentence: hotspot.sentence,
    chineseTranslation: hotspot.zh,
    contextNote:
      hotspot.contextNote ||
      hotspot.detail?.summary ||
      `This ${category} appears in the ${intentPlan.intentType.replace(/_/g, " ")} page.`,
    usefulVocabulary: (hotspot.detail?.vocabulary ?? [])
      .slice(0, 4)
      .map((item) => ({
        word: item.word,
        zh: item.zh || item.meaning || hotspot.zhLabel,
        ...(item.example ? { example: item.example } : {}),
      })),
    detailBullets: hotspot.detail?.detailBullets?.slice(0, 4) ?? [
      hotspot.reason || `Notice how ${hotspot.label} is used in this visual context.`,
      "Click to open a more detailed illustrated page.",
    ],
    nextPageTitle: hotspot.detail?.nextPageTitle || `${hotspot.label} detail`,
  }
  return {
    ...hotspot,
    category,
    pronunciationText: hotspot.pronunciationText || overlay.pronunciationText,
    contextNote: hotspot.contextNote || overlay.contextNote,
    detailPagePrompt: hotspot.detailPagePrompt || hotspot.nextPrompt,
    learningOverlay: overlay,
  }
}

function enrichNodeForOpenFlipbook(input: {
  node: LayerDemoNode
  intentPlan: OpenFlipbookIntentPlan
  visualBrief: OpenFlipbookVisualBrief
  imageRole: "root" | "detail"
  promptCacheKey?: string
}) {
  return {
    ...input.node,
    intentType: input.intentPlan.intentType,
    visualBrief: input.visualBrief,
    imageRole: input.imageRole,
    promptCacheKey: input.promptCacheKey,
    hotspots: input.node.hotspots.map((hotspot) =>
      enrichHotspotForOpenFlipbook(hotspot, input.intentPlan),
    ),
  } satisfies LayerDemoNode
}

function priorityForHotspot(input: {
  hotspot: LayerDemoHotspot
  contentPlan?: OpenFlipbookContentPlan
}) {
  const category = input.hotspot.category?.toLowerCase() ?? ""
  const label = input.hotspot.label.toLowerCase()
  const zhLabel = input.hotspot.zhLabel
  const primary = input.contentPlan?.contentHierarchy.primary ?? []
  const secondary = input.contentPlan?.contentHierarchy.secondary ?? []
  const primaryCategoryMatch = primary.some(
    (item) =>
      item.category.toLowerCase() === category ||
      item.enName.toLowerCase() === label ||
      item.zhName === zhLabel,
  )
  const secondaryCategoryMatch = secondary.some(
    (item) =>
      item.category.toLowerCase() === category ||
      item.enName.toLowerCase() === label ||
      item.zhName === zhLabel,
  )
  const expectedTypeMatch = input.contentPlan?.hotspotCandidates.some(
    (item) => item.toLowerCase() === category,
  )
  return (
    (primaryCategoryMatch ? 100 : 0) +
    (secondaryCategoryMatch ? 40 : 0) +
    (expectedTypeMatch ? 20 : 0) +
    (input.hotspot.drill?.state === "ready" ? -200 : 0) +
    (input.hotspot.confidence * 10)
  )
}

function createPlaceholderRootNode(input: {
  rootNodeId: string
  prompt: string
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
  promptCacheKey?: string
}): LayerDemoNode {
  const now = nowIso()
  const page: LayerDemoPage = {
    id: input.rootNodeId,
    userPrompt: input.prompt,
    imagePrompt: buildOpenFlipbookRootImagePrompt(input.prompt, {
      intentPlan: input.intentPlan,
      contentPlan: input.contentPlan,
      visualBrief: input.visualBrief,
    }),
    imageUrl: "",
    imageWidth: 1536,
    imageHeight: 864,
    hotspots: [],
    diagnostics: {
      imageModel: "pending",
      visionModel: "pending",
      createdAt: now,
      rawHotspotCount: 0,
      filteredHotspotCount: 0,
      warnings: ["root_image_pending"],
    },
  }
  return {
    ...page,
    depth: 0,
    title: input.prompt,
    intentType: input.intentPlan?.intentType,
    visualBrief: input.visualBrief,
    imageRole: "root",
    promptCacheKey: input.promptCacheKey,
    childNodeIds: [],
    createdAt: now,
  }
}

function createInitialLayerSession(input: {
  sessionId: string
  rootNode: LayerDemoNode
  maxDepth: number
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
  promptFrameworkVersion?: string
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
    maxDepth: input.maxDepth,
    intentPlan: input.intentPlan,
    contentPlan: input.contentPlan,
    visualBrief: input.visualBrief,
    promptFrameworkVersion: input.promptFrameworkVersion,
    learningMode: input.intentPlan?.learningMode,
    openFlipbookStatus: "creating",
    createdAt: now,
    updatedAt: now,
  }
}

async function markInitialSessionFailed(input: {
  sessionId: string
  rootNode: LayerDemoNode
  maxDepth: number
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
  promptFrameworkVersion?: string
  message: string
}) {
  const failedRoot: LayerDemoNode = {
    ...input.rootNode,
    diagnostics: {
      ...input.rootNode.diagnostics,
      warnings: [
        ...input.rootNode.diagnostics.warnings.filter(
          (warning) => warning !== "root_image_pending",
        ),
        "root_image_failed",
      ],
    },
  }
  const failedSession: LayerDemoFlipbookSession = {
    ...createInitialLayerSession({
      sessionId: input.sessionId,
      rootNode: failedRoot,
      maxDepth: input.maxDepth,
      intentPlan: input.intentPlan,
      contentPlan: input.contentPlan,
      visualBrief: input.visualBrief,
      promptFrameworkVersion: input.promptFrameworkVersion,
    }),
    openFlipbookStatus: "failed",
    openFlipbookError: input.message.slice(0, 220),
  }
  await writeOpenFlipbookLayerSession(failedSession)
}

async function maybeGenerateNodeLoopVideo(input: {
  sessionId: string
  node: LayerDemoNode
}) {
  if (process.env.OPENFLIPBOOK_GENERATE_LOOP_VIDEO?.toLowerCase() === "false") {
    return {
      node: {
        ...input.node,
        diagnostics: {
          ...input.node.diagnostics,
          warnings: [...input.node.diagnostics.warnings, "loop_video_skipped"],
        },
      },
      tailJob: null as OpenFlipbookJob | null,
      videoJob: null as OpenFlipbookJob | null,
    }
  }

  const tailJob = await createOpenFlipbookJob({
    sessionId: input.sessionId,
    type: "loop_tail_image",
    status: "queued",
    targetNodeId: input.node.id,
  })
  const videoJob = await createOpenFlipbookJob({
    sessionId: input.sessionId,
    type: "loop_video",
    status: "queued",
    targetNodeId: input.node.id,
    dependsOn: [tailJob.id],
  })
  const queuedNode: LayerDemoNode = {
    ...input.node,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [...input.node.diagnostics.warnings, "loop_video_queued"],
    },
  }
  after(async () => {
    try {
      await markOpenFlipbookJobRunning({
        sessionId: input.sessionId,
        jobId: tailJob.id,
      })
      await markOpenFlipbookJobRunning({
        sessionId: input.sessionId,
        jobId: videoJob.id,
      })
      const loop = await runOpenFlipbookQueued({
        queue: "video",
        timeoutMs: readEnvInteger("OPENFLIPBOOK_LOOP_VIDEO_TIMEOUT_MS", 900_000, 60_000, 1_800_000),
        task: () =>
          generateOpenFlipbookNodeLoopVideo({
            sessionId: input.sessionId,
            node: queuedNode,
          }),
      })
      const latestSession = await readLayerDemoSession(input.sessionId)
      await writeOpenFlipbookLayerSession({
        ...latestSession,
        nodes: {
          ...latestSession.nodes,
          [loop.node.id]: loop.node,
        },
      })
      await markOpenFlipbookJobReady({
        sessionId: input.sessionId,
        jobId: tailJob.id,
        targetNodeId: input.node.id,
      })
      await markOpenFlipbookJobReady({
        sessionId: input.sessionId,
        jobId: videoJob.id,
        targetNodeId: input.node.id,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : "loop_video_failed"
      await markOpenFlipbookJobFailed({
        sessionId: input.sessionId,
        jobId: tailJob.id,
        code: "loop_tail_image_failed",
        message,
      }).catch(() => undefined)
      await markOpenFlipbookJobFailed({
        sessionId: input.sessionId,
        jobId: videoJob.id,
        code: "loop_video_failed",
        message,
      }).catch(() => undefined)
      const latestSession = await readLayerDemoSession(input.sessionId).catch(() => null)
      if (!latestSession) return
      const latestNode = latestSession.nodes[input.node.id] ?? queuedNode
      await writeOpenFlipbookLayerSession({
        ...latestSession,
        nodes: {
          ...latestSession.nodes,
          [input.node.id]: {
            ...latestNode,
            diagnostics: {
              ...latestNode.diagnostics,
              warnings: [...latestNode.diagnostics.warnings, "loop_video_failed"],
            },
          },
        },
      }).catch(() => undefined)
    }
  })
  return {
    node: queuedNode,
    tailJob,
    videoJob,
  }
}

async function prefetchOpenFlipbookHotspots(input: {
  sessionId: string
  nodeId: string
  limit: number
}) {
  const session = await readOpenFlipbookSession(input.sessionId)
  const node = session.nodes[input.nodeId]
  if (!node || !canGenerateChild({ nodeDepth: node.depth, maxDepth: session.maxDepth })) {
    return
  }
  const candidates = node.hotspots
    .filter((hotspot) => hotspot.drill?.state !== "ready")
    .sort(
      (a, b) =>
        priorityForHotspot({ hotspot: b, contentPlan: session.contentPlan }) -
        priorityForHotspot({ hotspot: a, contentPlan: session.contentPlan }),
    )
    .slice(0, input.limit)

  for (const hotspot of candidates) {
    try {
      await drillOpenFlipbookWorkflow({
        sessionId: input.sessionId,
        body: {
          nodeId: node.id,
          hotspotId: hotspot.id,
          options: {
            generateTransition: true,
            trackTransition: false,
          },
        },
      })
    } catch (error) {
      console.warn("[openflipbook] prefetch failed:", {
        sessionId: input.sessionId,
        nodeId: node.id,
        hotspotId: hotspot.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

export async function createOpenFlipbookSessionWorkflow(
  input: Partial<OpenFlipbookSessionCreateRequest>,
) {
  const prompt = clampPrompt(input.prompt)
  const maxDepth = clampPositiveInteger(input.maxDepth, 3, 1, 5)
  const maxHotspotsPerNode = clampPositiveInteger(input.maxHotspotsPerNode, 5, 1, 8)
  const promptPlan = createOpenFlipbookPromptPlan(prompt)
  const rootPromptCacheKey = createOpenFlipbookPromptCacheKey({
    intentPlan: promptPlan.intentPlan,
    visualBrief: promptPlan.visualBrief,
    scope: "root",
    prompt,
  })
  const sessionId = `ofs_${randomUUID()}`
  const rootNodeId = `ofn_${randomUUID()}`
  const placeholderRoot = createPlaceholderRootNode({
    rootNodeId,
    prompt,
    intentPlan: promptPlan.intentPlan,
    contentPlan: promptPlan.contentPlan,
    visualBrief: promptPlan.visualBrief,
    promptCacheKey: rootPromptCacheKey,
  })
  await writeOpenFlipbookLayerSession(
    createInitialLayerSession({
      sessionId,
      rootNode: placeholderRoot,
      maxDepth,
      ...promptPlan,
    }),
  )
  const rootJob = await createOpenFlipbookJob({
    sessionId,
    type: "root_image",
    status: "queued",
    targetNodeId: rootNodeId,
  })
  await markOpenFlipbookJobRunning({ sessionId, jobId: rootJob.id })
  try {
    const rootImagePrompt = buildOpenFlipbookRootImagePrompt(prompt, promptPlan)
    const page = await runOpenFlipbookQueued({
      queue: "image",
      timeoutMs: readEnvInteger("OPENFLIPBOOK_IMAGE_TIMEOUT_MS", 360_000, 30_000, 900_000),
      task: () =>
        generateLayerDemoPage({
          prompt,
          pageId: rootNodeId,
          imagePrompt: rootImagePrompt,
          visionPrompt: buildOpenFlipbookHotspotPrompt({
            userPrompt: prompt,
            imagePrompt: rootImagePrompt,
            ...promptPlan,
          }),
          maxHotspots: maxHotspotsPerNode,
          imageStorage: {
            directorySegments: openFlipbookNodeDirectorySegments({
              sessionId,
              nodeId: rootNodeId,
            }),
            fileName: "image",
          },
          autoLabelStorage: {
            maskDirectorySegments: openFlipbookNodeMaskDirectorySegments({
              sessionId,
              nodeId: rootNodeId,
            }),
            cutoutDirectorySegments: openFlipbookNodeCutoutDirectorySegments({
              sessionId,
              nodeId: rootNodeId,
            }),
            metadataDirectorySegments: openFlipbookNodeMetadataDirectorySegments({
              sessionId,
              nodeId: rootNodeId,
            }),
          },
        }),
    })
    const enrichedRootNode = enrichNodeForOpenFlipbook({
      node: createRootNodeFromPage(page),
      intentPlan: promptPlan.intentPlan,
      visualBrief: promptPlan.visualBrief,
      imageRole: "root",
      promptCacheKey: rootPromptCacheKey,
    })
    const rootLoop = await maybeGenerateNodeLoopVideo({
      sessionId,
      node: enrichedRootNode,
    })
    const rootNode = rootLoop.node
    const layerSession = await createLayerDemoSession(rootNode, {
      sessionId,
      maxDepth,
    })
    await writeOpenFlipbookLayerSession({
      ...layerSession,
      ...promptPlan,
      learningMode: promptPlan.intentPlan.learningMode,
      openFlipbookStatus: "root_ready",
    })
    await markOpenFlipbookJobReady({
      sessionId: layerSession.id,
      jobId: rootJob.id,
      targetNodeId: rootNode.id,
    })
    await createOpenFlipbookJob({
      sessionId: layerSession.id,
      type: "hotspot_plan",
      status: "ready",
      targetNodeId: rootNode.id,
      dependsOn: [rootJob.id],
    })
    await createOpenFlipbookJob({
      sessionId: layerSession.id,
      type: "mask",
      status: rootNode.diagnostics.autoLabel?.maskCount ? "ready" : "skipped",
      targetNodeId: rootNode.id,
      dependsOn: [rootJob.id],
    })

    const session = await readOpenFlipbookSession(layerSession.id)
    if (input.prefetch) {
      const limit = readEnvInteger("OPENFLIPBOOK_PREFETCH_ROOT_LIMIT", 2, 1, 3)
      after(async () => {
        await prefetchOpenFlipbookHotspots({
          sessionId: layerSession.id,
          nodeId: rootNode.id,
          limit,
        })
      })
    }
    return {
      session,
      rootNode: session.nodes[rootNode.id],
      rootJobId: rootJob.id,
    }
  } catch (error) {
    const response =
      error instanceof OpenFlipbookWorkflowError
        ? { message: error.exposeMessage, status: error.status }
        : toExposeError(error)
    await markOpenFlipbookJobFailed({
      sessionId,
      jobId: rootJob.id,
      code: "root_image_failed",
      message: response.message,
    }).catch(() => undefined)
    await markInitialSessionFailed({
      sessionId,
      rootNode: placeholderRoot,
      maxDepth,
      ...promptPlan,
      message: response.message,
    }).catch(() => undefined)
    throw new OpenFlipbookWorkflowError("openflipbook create failed", {
      status: response.status,
      exposeMessage: response.message,
    })
  }
}

export async function drillOpenFlipbookWorkflow(input: {
  sessionId: string
  body: Partial<OpenFlipbookDrillRequest>
}) {
  const sessionId = input.sessionId
  const nodeId = typeof input.body.nodeId === "string" ? input.body.nodeId : ""
  const hotspotId =
    typeof input.body.hotspotId === "string" ? input.body.hotspotId : ""
  const options = input.body.options ?? {}
  const parentSession = await readOpenFlipbookSession(sessionId)
  const parentNode = parentSession.nodes[nodeId]
  const parentHotspot = parentNode?.hotspots.find((item) => item.id === hotspotId)
  if (!parentNode || !parentHotspot) {
    throw new OpenFlipbookWorkflowError("hotspot not found", {
      status: 404,
      exposeMessage: "节点或热点不存在",
    })
  }
  if (!canGenerateChild({ nodeDepth: parentNode.depth, maxDepth: parentSession.maxDepth })) {
    throw new OpenFlipbookWorkflowError("max depth reached", {
      status: 400,
      exposeMessage: "已经达到最大深入层级",
    })
  }
  const fallbackPromptPlan = createOpenFlipbookPromptPlan(parentSession.prompt)
  const promptPlan = {
    intentPlan: parentSession.intentPlan ?? fallbackPromptPlan.intentPlan,
    contentPlan: parentSession.contentPlan ?? fallbackPromptPlan.contentPlan,
    visualBrief: parentSession.visualBrief ?? fallbackPromptPlan.visualBrief,
  }
  const requestedChildPromptCacheKey = createOpenFlipbookPromptCacheKey({
    intentPlan: promptPlan.intentPlan,
    visualBrief: parentNode.visualBrief ?? promptPlan.visualBrief,
    scope: "detail",
    prompt: `${parentSession.prompt} / ${parentHotspot.label}`,
    sourceHotspotId: parentHotspot.id,
  })

  const cachedLayerSession = await readLayerDemoSession(sessionId)
  const cachedChild = Object.values(cachedLayerSession.nodes).find(
    (node) =>
      node.parentId === parentNode.id &&
      node.sourceHotspotId === parentHotspot.id &&
      node.promptCacheKey === requestedChildPromptCacheKey,
  )
  const hasStaleCachedChild = Object.values(cachedLayerSession.nodes).some(
    (node) =>
      node.parentId === parentNode.id &&
      node.sourceHotspotId === parentHotspot.id &&
      node.promptCacheKey !== requestedChildPromptCacheKey,
  )
  if (cachedChild && !options.forceRegenerateChild) {
    const cachedTransition = findTransitionByNodes(
      cachedLayerSession,
      parentNode.id,
      cachedChild.id,
    )
    const session = await readOpenFlipbookSession(sessionId)
    return {
      session,
      childNode: session.nodes[cachedChild.id] ?? toOpenFlipbookNode(cachedChild, sessionId),
      ...(cachedTransition
        ? {
            transition:
              session.transitions[cachedTransition.id] ??
              toOpenFlipbookTransition(cachedTransition, sessionId),
          }
        : {}),
      jobs: {},
      cached: {
        childNode: true,
        transition: Boolean(cachedTransition),
        trackSet: false,
      },
    }
  }

  const childNodeId = `ofn_${randomUUID()}`
  const childJob = await createOpenFlipbookJob({
    sessionId,
    type: "detail_image",
    status: "queued",
    targetNodeId: childNodeId,
    targetHotspotId: parentHotspot.id,
  })
  await markOpenFlipbookJobRunning({ sessionId, jobId: childJob.id })

  let drillResult: Awaited<ReturnType<typeof generateDrilldownNode>>
  try {
    const childImagePrompt = buildOpenFlipbookDetailImagePrompt({
      parentNode,
      hotspot: parentHotspot,
      intentPlan: promptPlan.intentPlan,
      visualBrief: parentNode.visualBrief ?? promptPlan.visualBrief,
    })
    drillResult = await runOpenFlipbookQueued({
      queue: "image",
      timeoutMs: readEnvInteger("OPENFLIPBOOK_DETAIL_TIMEOUT_MS", 420_000, 30_000, 900_000),
      task: () =>
        generateDrilldownNode({
          sessionId,
          parentNodeId: parentNode.id,
          hotspotId: parentHotspot.id,
          pageId: childNodeId,
          imagePrompt: childImagePrompt,
          visionPrompt: buildOpenFlipbookHotspotPrompt({
            userPrompt: `${parentSession.prompt} / ${parentHotspot.label}`,
            imagePrompt: childImagePrompt,
            intentPlan: promptPlan.intentPlan,
            contentPlan: promptPlan.contentPlan,
            visualBrief: parentNode.visualBrief ?? promptPlan.visualBrief,
          }),
          forceRegenerate: Boolean(options.forceRegenerateChild) || hasStaleCachedChild,
          storage: {
            imageDirectorySegments: openFlipbookNodeDirectorySegments({
              sessionId,
              nodeId: childNodeId,
            }),
            maskDirectorySegments: openFlipbookNodeMaskDirectorySegments({
              sessionId,
              nodeId: childNodeId,
            }),
            cutoutDirectorySegments: openFlipbookNodeCutoutDirectorySegments({
              sessionId,
              nodeId: childNodeId,
            }),
            metadataDirectorySegments: openFlipbookNodeMetadataDirectorySegments({
              sessionId,
              nodeId: childNodeId,
            }),
          },
        }),
    })
    const enrichedChildNode = enrichNodeForOpenFlipbook({
      node: drillResult.childNode,
      intentPlan: promptPlan.intentPlan,
      visualBrief: parentNode.visualBrief ?? promptPlan.visualBrief,
      imageRole: "detail",
      promptCacheKey: requestedChildPromptCacheKey,
    })
    drillResult = {
      ...drillResult,
      childNode: enrichedChildNode,
    }
    const latestAfterChild = await readLayerDemoSession(sessionId)
    await writeOpenFlipbookLayerSession({
      ...latestAfterChild,
      nodes: {
        ...latestAfterChild.nodes,
        [enrichedChildNode.id]: enrichedChildNode,
      },
    })
    const childLoop = await maybeGenerateNodeLoopVideo({
      sessionId,
      node: drillResult.childNode,
    })
    if (
      childLoop.node.loopVideoUrl !== drillResult.childNode.loopVideoUrl ||
      childLoop.node.loopTailImageUrl !== drillResult.childNode.loopTailImageUrl ||
      childLoop.node.diagnostics.warnings.length !==
        drillResult.childNode.diagnostics.warnings.length
    ) {
      const latestLayerSession = await readLayerDemoSession(sessionId)
      await writeOpenFlipbookLayerSession({
        ...latestLayerSession,
        nodes: {
          ...latestLayerSession.nodes,
          [childLoop.node.id]: childLoop.node,
        },
      })
      drillResult = {
        ...drillResult,
        childNode: childLoop.node,
      }
    }
    await markOpenFlipbookJobReady({
      sessionId,
      jobId: childJob.id,
      targetNodeId: drillResult.childNode.id,
    })
  } catch (error) {
    const response = toExposeError(error)
    await markOpenFlipbookJobFailed({
      sessionId,
      jobId: childJob.id,
      code: "detail_image_failed",
      message: response.message,
    }).catch(() => undefined)
    throw new OpenFlipbookWorkflowError("detail generation failed", {
      status: response.status,
      exposeMessage: response.message,
    })
  }

  let transitionJob: OpenFlipbookJob | undefined

  if (options.generateTransition !== false) {
    transitionJob = await createOpenFlipbookJob({
      sessionId,
      type: "transition_video",
      status: "queued",
      targetNodeId: drillResult.childNode.id,
      targetHotspotId: drillResult.hotspot.id,
      dependsOn: [childJob.id],
    })
    await markOpenFlipbookJobRunning({ sessionId, jobId: transitionJob.id })
    await updateNodeHotspotDrillState({
      sessionId,
      nodeId: drillResult.parentNode.id,
      hotspotId: drillResult.hotspot.id,
      drill: {
        childNodeId: drillResult.childNode.id,
        state: "generating_transition",
      },
    }).catch(() => undefined)

    const currentTransitionJob = transitionJob
    after(async () => {
      let transition: OpenFlipbookTransition | undefined
      try {
        const transitionResult = await runOpenFlipbookQueued({
          queue: "video",
          timeoutMs: readEnvInteger("OPENFLIPBOOK_VIDEO_TIMEOUT_MS", 900_000, 60_000, 1_800_000),
          task: () =>
            createOpenFlipbookTransition({
              sessionId,
              parentNode: toOpenFlipbookNode(drillResult.parentNode, sessionId),
              childNode: toOpenFlipbookNode(drillResult.childNode, sessionId),
              hotspot: {
                ...drillResult.hotspot,
                nodeId: drillResult.parentNode.id,
              },
              promptOverride: buildOpenFlipbookTransitionPrompt({
                parentNode: toOpenFlipbookNode(drillResult.parentNode, sessionId),
                childNode: toOpenFlipbookNode(drillResult.childNode, sessionId),
                hotspot: {
                  ...drillResult.hotspot,
                  nodeId: drillResult.parentNode.id,
                },
                intentPlan: promptPlan.intentPlan,
                visualBrief: promptPlan.visualBrief,
              }),
              forceRegenerate: Boolean(options.forceRegenerateTransition),
              storage: {
                directorySegments: openFlipbookTransitionDirectorySegments(sessionId),
              },
            }),
        })
        transition = toOpenFlipbookTransition(transitionResult.transition, sessionId)
        await markOpenFlipbookJobReady({
          sessionId,
          jobId: currentTransitionJob.id,
          targetTransitionId: transition.id,
        })
        await updateNodeHotspotDrillState({
          sessionId,
          nodeId: drillResult.parentNode.id,
          hotspotId: drillResult.hotspot.id,
          drill: {
            childNodeId: drillResult.childNode.id,
            transitionId: transition.id,
            state: "ready",
          },
        }).catch(() => undefined)
      } catch (error) {
        const message = error instanceof Error ? error.message : "transition_video_failed"
        await markOpenFlipbookJobFailed({
          sessionId,
          jobId: currentTransitionJob.id,
          code: "transition_video_failed",
          message,
        }).catch(() => undefined)
        await updateNodeHotspotDrillState({
          sessionId,
          nodeId: drillResult.parentNode.id,
          hotspotId: drillResult.hotspot.id,
          drill: {
            childNodeId: drillResult.childNode.id,
            state: "ready",
            error: message.slice(0, 180),
          },
        }).catch(() => undefined)
        return
      }

      if (!transition || options.trackTransition === false) return
      const trackJob = await createOpenFlipbookJob({
        sessionId,
        type: "track_video",
        status: "queued",
        targetNodeId: drillResult.childNode.id,
        targetHotspotId: drillResult.hotspot.id,
        targetTransitionId: transition.id,
        dependsOn: [currentTransitionJob.id],
      })
      const latestLayerSession = await readLayerDemoSession(sessionId)
      const existingTrack = latestLayerSession.tracks[transition.id]
      if (existingTrack && !options.forceRegenerateTrack) {
        await markOpenFlipbookJobReady({
          sessionId,
          jobId: trackJob.id,
          targetTransitionId: transition.id,
        })
        return
      }
      try {
        await markOpenFlipbookJobRunning({ sessionId, jobId: trackJob.id })
        await runOpenFlipbookQueued({
          queue: "cpu",
          timeoutMs: readEnvInteger("OPENFLIPBOOK_TRACK_TIMEOUT_MS", 240_000, 30_000, 900_000),
          task: () =>
            trackTransition({
              sessionId,
              transition,
              parentNode: drillResult.parentNode,
              childNode: drillResult.childNode,
              hotspot: drillResult.hotspot,
              forceRegenerate: Boolean(options.forceRegenerateTrack),
            }),
        })
        await markOpenFlipbookJobReady({
          sessionId,
          jobId: trackJob.id,
          targetTransitionId: transition.id,
        })
      } catch (error) {
        await markOpenFlipbookJobFailed({
          sessionId,
          jobId: trackJob.id,
          code: "track_video_failed",
          message: error instanceof Error ? error.message : "track_video_failed",
        }).catch(() => undefined)
      }
    })
  }

  await updateNodeHotspotDrillState({
    sessionId,
    nodeId: drillResult.parentNode.id,
    hotspotId: drillResult.hotspot.id,
    drill: {
      childNodeId: drillResult.childNode.id,
      state: transitionJob ? "generating_transition" : "ready",
    },
  }).catch(() => undefined)

  const session = await readOpenFlipbookSession(sessionId)
  return {
    session,
    childNode:
      session.nodes[drillResult.childNode.id] ??
      toOpenFlipbookNode(drillResult.childNode, sessionId),
    jobs: {
      childJobId: childJob.id,
      ...(transitionJob ? { transitionJobId: transitionJob.id } : {}),
    },
    cached: {
      childNode: drillResult.cached,
      transition: false,
      trackSet: false,
    },
  }
}

export async function getOpenFlipbookJobStatus(input: {
  sessionId: string
  jobId: string
}) {
  const [session, job] = await Promise.all([
    readOpenFlipbookSession(input.sessionId),
    readOpenFlipbookJob(input),
  ])
  if (!job) {
    throw new OpenFlipbookWorkflowError("job not found", {
      status: 404,
      exposeMessage: "任务不存在",
    })
  }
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
  if (
    job.type === "transition_video" &&
    job.status === "running" &&
    recoveredTransition?.status === "ready"
  ) {
    await markOpenFlipbookJobReady({
      sessionId: input.sessionId,
      jobId: job.id,
      targetTransitionId: recoveredTransition.id,
    }).catch(() => undefined)
    return getOpenFlipbookJobStatus(input)
  }
  const trackSet = job.targetTransitionId
    ? session.tracks[job.targetTransitionId]
    : undefined
  return {
    session,
    job,
    ...(job.targetNodeId ? { node: session.nodes[job.targetNodeId] } : {}),
    ...(recoveredTransition ? { transition: recoveredTransition } : {}),
    ...(trackSet ? { trackSet } : {}),
    ready: job.status === "ready" || job.status === "failed" || job.status === "skipped",
  }
}

export async function retryOpenFlipbookJob(input: {
  sessionId: string
  jobId: string
}) {
  const jobs = await readOpenFlipbookJobs(input.sessionId)
  const job = jobs[input.jobId]
  if (!job) {
    throw new OpenFlipbookWorkflowError("job not found", {
      status: 404,
      exposeMessage: "任务不存在",
    })
  }
  const nextJob = await updateOpenFlipbookJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      status: "queued",
      retryCount: job.retryCount + 1,
      error: undefined,
      startedAt: undefined,
      finishedAt: undefined,
    },
  })
  const session = await readOpenFlipbookSession(input.sessionId)
  return {
    session,
    job: nextJob,
  }
}

export function toOpenFlipbookWorkflowErrorResponse(error: unknown) {
  if (error instanceof OpenFlipbookWorkflowError) {
    return {
      message: error.exposeMessage,
      status: error.status,
    }
  }
  const response = toExposeError(error)
  return {
    message: response.message,
    status: response.status,
  }
}
