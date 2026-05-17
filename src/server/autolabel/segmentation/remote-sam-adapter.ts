import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import type {
  AutoLabelConfig,
  SegmentationAdapter,
  SegmentationMask,
} from "@/src/server/autolabel/autolabel-types"
import { normalizeBox } from "@/src/server/autolabel/bbox-fusion"
import type { LayerDemoBox, LayerDemoMaskAsset } from "@/types/layer-demo"

function parseBox(value: unknown): LayerDemoBox | undefined {
  if (!value || typeof value !== "object") return undefined
  const record = value as Partial<Record<keyof LayerDemoBox, unknown>>
  if (
    typeof record.x !== "number" ||
    typeof record.y !== "number" ||
    typeof record.w !== "number" ||
    typeof record.h !== "number"
  ) {
    return undefined
  }
  return (
    normalizeBox({
      x: record.x,
      y: record.y,
      w: record.w,
      h: record.h,
    }) ?? undefined
  )
}

function parseSource(value: unknown): LayerDemoMaskAsset["source"] {
  return value === "mobile_sam" ||
    value === "sam_hq" ||
    value === "sam2" ||
    value === "remote_sam"
    ? value
    : "remote_sam"
}

async function persistBase64Png(input: {
  outputDir: string
  hotspotId: string
  suffix: string
  value: string
}) {
  const match = input.value.match(/^data:image\/png;base64,(.*)$/)
  const b64 = match ? match[1] : input.value
  await mkdir(input.outputDir, { recursive: true })
  const filePath = path.join(input.outputDir, `${input.hotspotId}-${input.suffix}.png`)
  await writeFile(filePath, Buffer.from(b64, "base64"))
  return path.relative(process.cwd(), filePath).replace(/\\/g, "/")
}

function parseNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

export function createRemoteSamAdapter(config: AutoLabelConfig): SegmentationAdapter {
  return {
    id: "remote_sam",
    kind: "segmentation",
    async isAvailable() {
      return Boolean(config.remoteSamUrl)
    },
    async segment(input) {
      if (!config.remoteSamUrl) return []
      const response = await fetch(config.remoteSamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(config.remoteSamApiKey
            ? { Authorization: `Bearer ${config.remoteSamApiKey}` }
            : {}),
        },
        body: JSON.stringify({
          imageUrl: input.imageUrl,
          imageWidth: input.imageWidth,
          imageHeight: input.imageHeight,
          boxes: input.hotspots.map((hotspot) => ({
            id: hotspot.id,
            phrase: hotspot.phrase,
            bbox: hotspot.box,
          })),
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      })
      if (!response.ok) {
        throw new Error(`remote_sam_http_${response.status}`)
      }

      const data = (await response.json().catch(() => null)) as
        | {
            results?: Array<{
              hotspotId?: unknown
              id?: unknown
              maskBase64?: unknown
              cutoutBase64?: unknown
              maskUrl?: unknown
              cutoutUrl?: unknown
              areaRatio?: unknown
              score?: unknown
              bbox?: unknown
              bboxCoverage?: unknown
              edgeTouchRatio?: unknown
              componentCount?: unknown
              source?: unknown
              durationMs?: unknown
            }>
          }
        | null

      const results = data?.results ?? []
      const masks: SegmentationMask[] = []
      for (const item of results) {
        const hotspotId =
          typeof item.hotspotId === "string"
            ? item.hotspotId
            : typeof item.id === "string"
              ? item.id
              : ""
        if (!hotspotId) continue

        let maskPath: string | null = null
        if (typeof item.maskBase64 === "string" && item.maskBase64.trim()) {
          maskPath = await persistBase64Png({
            outputDir: input.outputDir,
            hotspotId,
            suffix: "remote-mask",
            value: item.maskBase64,
          })
        } else if (typeof item.maskUrl === "string" && item.maskUrl.startsWith("/")) {
          maskPath = path.join("public", item.maskUrl.replace(/^\/+/, "")).replace(/\\/g, "/")
        }
        if (!maskPath) continue

        let cutoutPath: string | undefined
        if (typeof item.cutoutBase64 === "string" && item.cutoutBase64.trim()) {
          cutoutPath = await persistBase64Png({
            outputDir: input.outputDir,
            hotspotId,
            suffix: "remote-cutout",
            value: item.cutoutBase64,
          })
        } else if (typeof item.cutoutUrl === "string" && item.cutoutUrl.startsWith("/")) {
          cutoutPath = path.join("public", item.cutoutUrl.replace(/^\/+/, "")).replace(/\\/g, "/")
        }

        masks.push({
          hotspotId,
          maskPath,
          ...(cutoutPath ? { cutoutPath } : {}),
          areaRatio: parseNumber(item.areaRatio) ?? 0,
          score: parseNumber(item.score),
          bbox: parseBox(item.bbox),
          bboxCoverage: parseNumber(item.bboxCoverage),
          edgeTouchRatio: parseNumber(item.edgeTouchRatio),
          componentCount:
            typeof item.componentCount === "number" && Number.isFinite(item.componentCount)
              ? item.componentCount
              : undefined,
          source: parseSource(item.source),
          durationMs:
            typeof item.durationMs === "number" && Number.isFinite(item.durationMs)
              ? item.durationMs
              : 0,
        })
      }
      return masks
    },
  }
}
