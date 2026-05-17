import { readFile } from "node:fs/promises"
import path from "node:path"

import type { LayerDemoFlipbookSession } from "@/types/layer-demo"

export type LayerDemoShowcaseData = {
  session: LayerDemoFlipbookSession
  showcaseHotspotId: string
  showcaseTransitionId: string
  videoManifest?: {
    provider?: string
    uploadedAt?: string
    files?: Record<
      string,
      {
        url?: string
        objectKey?: string
        bytes?: number
        uploadedAt?: string
      }
    >
  }
  detailFrames?: {
    items?: Record<
      string,
      {
        status?: string
        imageUrl?: string
        provider?: string
      }
    >
  }
  detailNodes?: {
    items?: Record<
      string,
      {
        nodeId?: string
        title?: string
        imageUrl?: string
        hotspots?: LayerDemoFlipbookSession["nodes"][string]["hotspots"]
        diagnostics?: LayerDemoFlipbookSession["nodes"][string]["diagnostics"]
      }
    >
  }
  klingTransitions?: {
    items?: Record<
      string,
      {
        status?: string
        taskId?: string
        duration?: string
        videoUrl?: string
        startImageUrl?: string
        endImageUrl?: string
      }
    >
  }
}

async function readJsonIfExists(filePath: string) {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as unknown
  } catch {
    return null
  }
}

function cloudVideoUrl(
  manifest: LayerDemoShowcaseData["videoManifest"] | undefined,
  value: unknown,
) {
  if (typeof value !== "string") return value
  if (!value.endsWith(".mp4")) return value
  return manifest?.files?.[value]?.url ?? value
}

function applyCloudVideoUrlsDeep<T>(
  value: T,
  manifest: LayerDemoShowcaseData["videoManifest"] | undefined,
): T {
  const mapped = cloudVideoUrl(manifest, value)
  if (mapped !== value) return mapped as T
  if (Array.isArray(value)) {
    return value.map((item) => applyCloudVideoUrlsDeep(item, manifest)) as T
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        applyCloudVideoUrlsDeep(child, manifest),
      ]),
    ) as T
  }
  return value
}

function omitShowcaseLocalOnlyFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => omitShowcaseLocalOnlyFields(item)) as T
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "output" && key !== "legacyLoopVideos")
        .map(([key, child]) => [key, omitShowcaseLocalOnlyFields(child)]),
    ) as T
  }
  return value
}

function applyCloudVideoUrlsToSession(
  session: LayerDemoFlipbookSession,
  manifest: LayerDemoShowcaseData["videoManifest"] | undefined,
) {
  if (!manifest?.files) return session
  return applyCloudVideoUrlsDeep(session, manifest)
}

function applyCloudVideoUrlsToKlingTransitions(
  transitions: LayerDemoShowcaseData["klingTransitions"] | undefined,
  manifest: LayerDemoShowcaseData["videoManifest"] | undefined,
) {
  if (!transitions?.items || !manifest?.files) return transitions
  return applyCloudVideoUrlsDeep(transitions, manifest)
}

export async function readLayerDemoShowcaseData(): Promise<LayerDemoShowcaseData> {
  const baseDir = path.join(
    process.cwd(),
    "public",
    "layer-demo-showcase",
    "security-tray",
  )
  const data = JSON.parse(
    await readFile(path.join(baseDir, "showcase-session.json"), "utf8"),
  ) as LayerDemoShowcaseData
  const detailFrames = await readJsonIfExists(
    path.join(baseDir, "detail-frames", "detail-frame-summary.json"),
  )
  const detailNodes = await readJsonIfExists(
    path.join(baseDir, "detail-frames", "detail-node-summary.json"),
  )
  const klingTransitions = await readJsonIfExists(
    path.join(baseDir, "transitions", "kling-detail-transition-summary.json"),
  )
  const videoManifest = await readJsonIfExists(
    path.join(baseDir, "video-url-manifest.json"),
  ) as LayerDemoShowcaseData["videoManifest"] | null
  const manifest = videoManifest ?? undefined
  const cloudSession = applyCloudVideoUrlsToSession(
    data.session,
    manifest,
  )
  const cloudKlingTransitions = applyCloudVideoUrlsToKlingTransitions(
    klingTransitions && typeof klingTransitions === "object"
      ? omitShowcaseLocalOnlyFields(
          klingTransitions as LayerDemoShowcaseData["klingTransitions"],
        )
      : undefined,
    manifest,
  )
  const cloudDetailFrames =
    detailFrames && typeof detailFrames === "object"
      ? applyCloudVideoUrlsDeep(
          omitShowcaseLocalOnlyFields(
            detailFrames as LayerDemoShowcaseData["detailFrames"],
          ),
          manifest,
        )
      : null
  const cloudDetailNodes =
    detailNodes && typeof detailNodes === "object"
      ? applyCloudVideoUrlsDeep(
          omitShowcaseLocalOnlyFields(
            detailNodes as LayerDemoShowcaseData["detailNodes"],
          ),
          manifest,
        )
      : null

  return {
    ...data,
    session: cloudSession,
    ...(cloudDetailFrames ? { detailFrames: cloudDetailFrames } : {}),
    ...(cloudDetailNodes
      ? { detailNodes: cloudDetailNodes }
      : {}),
    ...(cloudKlingTransitions && typeof cloudKlingTransitions === "object"
      ? {
          klingTransitions: cloudKlingTransitions,
        }
      : {}),
  }
}
