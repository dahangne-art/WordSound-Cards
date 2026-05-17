import "server-only"

import { randomUUID } from "node:crypto"

import { buildLayerDemoChildImagePrompt } from "@/src/server/integrations/ai/layer-demo-drilldown-prompts"
import {
  generateLayerDemoPage,
  toLayerDemoErrorResponse,
} from "@/src/server/services/layer-demo-service"
import {
  addNodeToSession,
  canDrillNode,
  createChildNode,
  findChildNodeByHotspot,
  readLayerDemoSession,
  updateNodeHotspotDrillState,
} from "@/src/server/services/layer-demo-session-service"
import type {
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoNode,
} from "@/types/layer-demo"

export class LayerDemoDrilldownError extends Error {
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
    this.name = "LayerDemoDrilldownError"
    this.status = options?.status ?? 500
    this.exposeMessage = options?.exposeMessage ?? message
  }
}

function requireText(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw new LayerDemoDrilldownError(`missing ${label}`, {
      status: 400,
      exposeMessage: `缺少 ${label}`,
    })
  }
  return value.trim()
}

export async function generateDrilldownNode(input: {
  sessionId: string
  parentNodeId: string
  hotspotId: string
  pageId?: string
  imagePrompt?: string
  visionPrompt?: string
  forceRegenerate?: boolean
  storage?: {
    imageDirectorySegments?: string[]
    maskDirectorySegments?: string[]
    cutoutDirectorySegments?: string[]
    metadataDirectorySegments?: string[]
  }
}): Promise<{
  session: LayerDemoFlipbookSession
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
  childNode: LayerDemoNode
  cached: boolean
}> {
  const sessionId = requireText(input.sessionId, "sessionId")
  const parentNodeId = requireText(input.parentNodeId, "parentNodeId")
  const hotspotId = requireText(input.hotspotId, "hotspotId")
  const session = await readLayerDemoSession(sessionId)
  const parentNode = session.nodes[parentNodeId]
  if (!parentNode) {
    throw new LayerDemoDrilldownError("parent node not found", {
      status: 404,
      exposeMessage: "父节点不存在",
    })
  }
  if (
    !parentNode.imageUrl ||
    typeof parentNode.imageWidth !== "number" ||
    typeof parentNode.imageHeight !== "number"
  ) {
    throw new LayerDemoDrilldownError("invalid parent node image", {
      status: 400,
      exposeMessage: "父节点图片数据不完整",
    })
  }
  if (!Number.isFinite(parentNode.depth) || parentNode.depth < 0) {
    throw new LayerDemoDrilldownError("invalid parent node depth", {
      status: 400,
      exposeMessage: "父节点层级不合法",
    })
  }
  const hotspot = parentNode.hotspots.find((item) => item.id === hotspotId)
  if (!hotspot) {
    throw new LayerDemoDrilldownError("hotspot not found", {
      status: 404,
      exposeMessage: "热点不存在",
    })
  }
  if (!canDrillNode(parentNode, session.maxDepth)) {
    throw new LayerDemoDrilldownError("max depth reached", {
      status: 400,
      exposeMessage: "已经达到最大深入层级",
    })
  }

  if (!input.forceRegenerate) {
    const cachedChild = findChildNodeByHotspot(session, parentNodeId, hotspotId)
    if (cachedChild) {
      return {
        session,
        parentNode,
        hotspot,
        childNode: cachedChild,
        cached: true,
      }
    }
  }

  await updateNodeHotspotDrillState({
    sessionId,
    nodeId: parentNode.id,
    hotspotId: hotspot.id,
    drill: {
      state: "generating_child",
    },
  })

  try {
    const childImagePrompt =
      input.imagePrompt ??
      buildLayerDemoChildImagePrompt({
        parentNode,
        hotspot,
      })
    const page = await generateLayerDemoPage({
      prompt: `${parentNode.userPrompt} / ${hotspot.label}`,
      pageId: input.pageId ?? `ldn_${randomUUID()}`,
      imagePrompt: childImagePrompt,
      visionPrompt: input.visionPrompt,
      referenceImageUrls: [parentNode.imageUrl],
      imageStorage: input.storage?.imageDirectorySegments
        ? {
            directorySegments: input.storage.imageDirectorySegments,
            fileName: "image",
          }
        : undefined,
      autoLabelStorage: input.storage
        ? {
            maskDirectorySegments: input.storage.maskDirectorySegments,
            cutoutDirectorySegments: input.storage.cutoutDirectorySegments,
            metadataDirectorySegments: input.storage.metadataDirectorySegments,
          }
        : undefined,
      maxHotspots: Math.max(
        1,
        Math.min(
          5,
          Number.parseInt(process.env.LAYER_DEMO_CHILD_MAX_HOTSPOTS ?? "5", 10) ||
            5,
        ),
      ),
    })
    const childNode = createChildNode({
      page,
      parentNode,
      hotspot,
    })
    const nextSession = await addNodeToSession(sessionId, childNode)
    await updateNodeHotspotDrillState({
      sessionId,
      nodeId: parentNode.id,
      hotspotId: hotspot.id,
      drill: {
        childNodeId: childNode.id,
        state: "ready",
      },
    })
    return {
      session: nextSession,
      parentNode,
      hotspot,
      childNode,
      cached: false,
    }
  } catch (error) {
    const response = toLayerDemoErrorResponse(error)
    await updateNodeHotspotDrillState({
      sessionId,
      nodeId: parentNode.id,
      hotspotId: hotspot.id,
      drill: {
        state: "failed",
        error: response.message,
      },
    }).catch(() => undefined)
    throw new LayerDemoDrilldownError("child generation failed", {
      status: response.status,
      exposeMessage: response.message,
    })
  }
}

export function toLayerDemoDrilldownErrorResponse(error: unknown) {
  if (error instanceof LayerDemoDrilldownError) {
    return {
      message: error.exposeMessage,
      status: error.status,
    }
  }
  return null
}
