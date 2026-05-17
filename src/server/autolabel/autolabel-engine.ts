import "server-only"

import { mkdir } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig, resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import type {
  AutoLabelInput,
  AutoLabelOutput,
  AutoLabelModelAvailability,
  GroundingCandidate,
  NormalizedGroundingPhrase,
  SegmentationMask,
} from "@/src/server/autolabel/autolabel-types"
import { boxIou, fuseBoxes } from "@/src/server/autolabel/bbox-fusion"
import {
  buildAutoLabelDiagnostics,
  buildDisabledAutoLabelDiagnostics,
} from "@/src/server/autolabel/diagnostics"
import { writeAutoLabelSourceImage } from "@/src/server/autolabel/image-path"
import { selectGroundingModel, selectSegmentationModel } from "@/src/server/autolabel/model-registry"
import { normalizeGroundingPhrase } from "@/src/server/autolabel/phrase-normalizer"
import { createGptVisionGroundingAdapter } from "@/src/server/autolabel/grounding/gpt-vision-grounding-adapter"
import { createGroundingAdapterForModel } from "@/src/server/autolabel/grounding/grounding-adapter"
import {
  persistAutoLabelMetadata,
  persistMaskAsset,
  readAutoLabelMetadata,
} from "@/src/server/autolabel/postprocess/mask-storage"
import { evaluateMaskQuality } from "@/src/server/autolabel/postprocess/mask-quality"
import { createSegmentationAdapterForModel } from "@/src/server/autolabel/segmentation/segmentation-adapter"
import type { LayerDemoAutoLabelDiagnostics, LayerDemoHotspot } from "@/types/layer-demo"

function bboxOnlyHotspot(hotspot: LayerDemoHotspot): LayerDemoHotspot {
  const { grounding: _grounding, mask: _mask, fallbackReason: _fallbackReason, ...cleanHotspot } = hotspot
  return {
    ...cleanHotspot,
    source: "gpt_vision_bbox",
    status: "bbox_only",
  }
}

function boxesClose(
  a: LayerDemoHotspot["bbox"] | undefined,
  b: LayerDemoHotspot["bbox"] | undefined,
) {
  if (!a || !b) return false
  return (
    Math.abs(a.x - b.x) <= 0.004 &&
    Math.abs(a.y - b.y) <= 0.004 &&
    Math.abs(a.w - b.w) <= 0.004 &&
    Math.abs(a.h - b.h) <= 0.004
  )
}

function parseCachedAutoLabelMetadata(value: unknown) {
  const record = value as {
    cache?: {
      imageWidth?: unknown
      imageHeight?: unknown
      maskPostprocess?: unknown
    }
    diagnostics?: unknown
    hotspots?: unknown[]
  } | null
  if (!record || !Array.isArray(record.hotspots)) return null
  return {
    cache: record.cache,
    diagnostics: record.diagnostics as LayerDemoAutoLabelDiagnostics | undefined,
    hotspots: record.hotspots
      .map((item) => item as Partial<LayerDemoHotspot>)
      .filter(
        (item): item is Pick<LayerDemoHotspot, "id" | "bbox" | "status"> &
          Partial<LayerDemoHotspot> =>
          typeof item.id === "string" &&
          item.bbox !== undefined &&
          typeof item.status === "string",
      ),
  }
}

function postprocessSignature(config: ReturnType<typeof readAutoLabelConfig>) {
  return {
    blurRadius: config.maskBlurRadius,
    dilatePixels: config.maskDilatePixels,
    erodePixels: config.maskErodePixels,
    minComponentArea: config.maskMinComponentArea,
    alpha: config.maskAlpha,
  }
}

function samePostprocessSignature(a: unknown, b: ReturnType<typeof postprocessSignature>) {
  const value = a as Partial<ReturnType<typeof postprocessSignature>> | null
  if (!value) return false
  return (
    value.blurRadius === b.blurRadius &&
    value.dilatePixels === b.dilatePixels &&
    value.erodePixels === b.erodePixels &&
    value.minComponentArea === b.minComponentArea &&
    value.alpha === b.alpha
  )
}

async function readReusableAutoLabelCache(input: AutoLabelInput & {
  config: ReturnType<typeof readAutoLabelConfig>
}) {
  const cached = parseCachedAutoLabelMetadata(
    await readAutoLabelMetadata({
      pageId: input.pageId,
      directorySegments: input.storage?.metadataDirectorySegments,
    }).catch(() => null),
  )
  if (!cached) return null
  if (cached.cache?.imageWidth !== input.imageWidth) return null
  if (cached.cache?.imageHeight !== input.imageHeight) return null
  if (!samePostprocessSignature(cached.cache?.maskPostprocess, postprocessSignature(input.config))) {
    return null
  }

  const byId = new Map(cached.hotspots.map((hotspot) => [hotspot.id, hotspot]))
  const hotspots = input.hotspots.map((hotspot) => {
    const cachedHotspot = byId.get(hotspot.id)
    if (!cachedHotspot || !boxesClose(cachedHotspot.bbox, hotspot.bbox)) {
      return bboxOnlyHotspot(hotspot)
    }
    return {
      ...hotspot,
      grounding: cachedHotspot.grounding,
      mask: cachedHotspot.mask,
      fallbackReason: cachedHotspot.fallbackReason,
      source: cachedHotspot.source ?? hotspot.source,
      status: cachedHotspot.status,
    }
  })
  const reusableCount = hotspots.filter((hotspot) => Boolean(hotspot.mask)).length
  if (!reusableCount) return null
  const diagnostics =
    cached.diagnostics ??
    buildAutoLabelDiagnostics({
      config: input.config,
      hotspots,
      groundingProvider: input.config.groundingProvider,
      segmentationProvider: input.config.segmentationProvider,
      durationMs: 0,
      warnings: [],
    })
  return {
    hotspots,
    diagnostics: {
      ...diagnostics,
      warnings: [...diagnostics.warnings, "mask_cache_reused"],
      totalDurationMs: 0,
    },
  }
}

function contourFromBox(box: LayerDemoHotspot["bbox"] | undefined) {
  if (!box) return undefined
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ]
}

function normalizeContour(
  contour: Array<{ x: number; y: number }> | undefined,
  fallbackBox: LayerDemoHotspot["bbox"] | undefined,
) {
  if (contour?.length) {
    const points = contour
      .filter(
        (point) =>
          Number.isFinite(point.x) &&
          point.x >= 0 &&
          point.x <= 1 &&
          Number.isFinite(point.y) &&
          point.y >= 0 &&
          point.y <= 1,
      )
      .slice(0, 160)
    if (points.length >= 3) return points
  }
  return contourFromBox(fallbackBox)
}

function tokenizeGroundingText(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2)
}

function labelMatchScore(candidate: GroundingCandidate, phrase: NormalizedGroundingPhrase) {
  const rawLabel = (candidate.rawLabel ?? "").toLowerCase()
  if (!rawLabel) return 0
  const aliases = [phrase.primary, ...phrase.aliases]
    .map((item) => item.toLowerCase().trim())
    .filter(Boolean)
  if (aliases.some((alias) => rawLabel.includes(alias))) return 1

  const terms = new Set(aliases.flatMap(tokenizeGroundingText))
  if (!terms.size) return 0
  const hits = [...terms].filter((term) => rawLabel.includes(term)).length
  return Math.min(1, hits / Math.min(terms.size, 3))
}

function centerProximityScore(a: LayerDemoHotspot["bbox"], b: LayerDemoHotspot["bbox"]) {
  const ax = a.x + a.w / 2
  const ay = a.y + a.h / 2
  const bx = b.x + b.w / 2
  const by = b.y + b.h / 2
  const distance = Math.hypot(ax - bx, ay - by)
  return Math.max(0, 1 - distance / 0.55)
}

function selectGroundingCandidate(input: {
  candidates: GroundingCandidate[]
  hotspot: LayerDemoHotspot
  phrase: NormalizedGroundingPhrase
}) {
  return input.candidates
    .map((candidate, index) => {
      const overlap = boxIou(input.hotspot.bbox, candidate.bbox)
      const labelScore = labelMatchScore(candidate, input.phrase)
      const proximity = centerProximityScore(input.hotspot.bbox, candidate.bbox)
      return {
        candidate,
        score:
          overlap * 1.8 +
          proximity * 0.35 +
          labelScore * 0.45 +
          candidate.confidence * 0.35 -
          index * 0.001,
      }
    })
    .sort((a, b) => b.score - a.score)[0]?.candidate
}

function phraseForHotspot(input: AutoLabelInput, hotspot: LayerDemoHotspot) {
  return normalizeGroundingPhrase({
    label: hotspot.label,
    zhLabel: hotspot.zhLabel,
    groundingPhrase: hotspot.groundingPhrase,
    userPrompt: input.userPrompt,
  })
}

function fuseGroundingCandidate(input: {
  hotspot: LayerDemoHotspot
  phrase: NormalizedGroundingPhrase
  candidates: GroundingCandidate[]
}) {
  const config = readAutoLabelConfig()
  const selected = selectGroundingCandidate({
    candidates: input.candidates,
    hotspot: input.hotspot,
    phrase: input.phrase,
  })
  if (!selected) return null
  const fused = fuseBoxes({
    visionBox: input.hotspot.bbox,
    groundingBox: selected.bbox,
    groundingConfidence: selected.confidence,
    minConfidence: config.groundingMinConfidence,
    minArea: config.segmentationMinAreaRatio,
    maxArea: config.segmentationMaxAreaRatio,
  })
  return {
    phrase: input.phrase.primary,
    candidate: {
      ...selected,
      bbox: fused.box,
      source: fused.source === "grounding" ? selected.source : "gpt_vision_bbox",
    },
    warnings: fused.warnings,
  }
}

function disabledOutput(input: AutoLabelInput, durationMs: number): AutoLabelOutput {
  const config = readAutoLabelConfig()
  return {
    hotspots: input.hotspots.map(bboxOnlyHotspot),
    diagnostics: buildDisabledAutoLabelDiagnostics({
      config,
      hotspotCount: input.hotspots.length,
      durationMs,
      warnings: ["autolabel_disabled"],
    }),
  }
}

async function detectGrounding(input: AutoLabelInput & {
  hotspot: LayerDemoHotspot
  imagePath: string
  pageDir: string
  model: AutoLabelModelAvailability | null
}) {
  const config = readAutoLabelConfig()
  const phrase = phraseForHotspot(input, input.hotspot)
  if (config.mode === "remote" && input.model?.runtime !== "http") {
    return null
  }
  const fallbackAdapter = createGptVisionGroundingAdapter()
  const adapter = createGroundingAdapterForModel(input.model, config)

  let candidates = await adapter.detect({
    imagePath: input.imagePath,
    pageDir: input.pageDir,
    imageUrl: input.imageUrl,
    imageWidth: input.imageWidth,
    imageHeight: input.imageHeight,
    hotspot: input.hotspot,
    phrase,
  })
  if (!candidates.length && adapter.id !== fallbackAdapter.id) {
    candidates = await fallbackAdapter.detect({
      imagePath: input.imagePath,
      pageDir: input.pageDir,
      imageUrl: input.imageUrl,
      imageWidth: input.imageWidth,
      imageHeight: input.imageHeight,
      hotspot: input.hotspot,
      phrase,
    })
  }
  return fuseGroundingCandidate({
    hotspot: input.hotspot,
    phrase,
    candidates,
  })
}

async function detectGroundings(input: AutoLabelInput & {
  hotspots: LayerDemoHotspot[]
  imagePath: string
  pageDir: string
  model: AutoLabelModelAvailability | null
  warnings: string[]
}) {
  const config = readAutoLabelConfig()
  const fallbackAdapter = createGptVisionGroundingAdapter()
  const adapter = createGroundingAdapterForModel(input.model, config)
  const canUseBatch =
    Boolean(adapter.detectBatch) &&
    !(config.mode === "remote" && input.model?.runtime !== "http")
  const phraseById = new Map(
    input.hotspots.map((hotspot) => [hotspot.id, phraseForHotspot(input, hotspot)]),
  )
  let batchCandidates = new Map<string, GroundingCandidate[]>()

  if (canUseBatch && adapter.detectBatch) {
    try {
      batchCandidates = await adapter.detectBatch({
        imagePath: input.imagePath,
        pageDir: input.pageDir,
        imageUrl: input.imageUrl,
        imageWidth: input.imageWidth,
        imageHeight: input.imageHeight,
        items: input.hotspots.map((hotspot) => ({
          hotspot,
          phrase: phraseById.get(hotspot.id) ?? phraseForHotspot(input, hotspot),
        })),
      })
    } catch (error) {
      input.warnings.push(
        `grounding_batch_failed:${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }

  const output = new Map<
    string,
    | {
        phrase: string
        candidate: GroundingCandidate
        warnings: string[]
      }
    | null
  >()

  for (const hotspot of input.hotspots) {
    const phrase = phraseById.get(hotspot.id) ?? phraseForHotspot(input, hotspot)
    const batchGrounding = fuseGroundingCandidate({
      hotspot,
      phrase,
      candidates: batchCandidates.get(hotspot.id) ?? [],
    })
    if (batchGrounding) {
      output.set(hotspot.id, batchGrounding)
      continue
    }

    if (canUseBatch) {
      const fallbackCandidates = await fallbackAdapter.detect({
        imagePath: input.imagePath,
        pageDir: input.pageDir,
        imageUrl: input.imageUrl,
        imageWidth: input.imageWidth,
        imageHeight: input.imageHeight,
        hotspot,
        phrase,
      })
      output.set(
        hotspot.id,
        fuseGroundingCandidate({
          hotspot,
          phrase,
          candidates: fallbackCandidates,
        }),
      )
      continue
    }

    const fallbackGrounding = await detectGrounding({
      ...input,
      hotspot,
      imagePath: input.imagePath,
      pageDir: input.pageDir,
      model: input.model,
    }).catch((error) => {
      input.warnings.push(
        `grounding_failed:${hotspot.id}:${
          error instanceof Error ? error.message : String(error)
        }`,
      )
      return null
    })
    output.set(hotspot.id, fallbackGrounding)
  }

  return output
}

async function segmentMasks(input: {
  autoLabelInput: AutoLabelInput
  imagePath: string
  pageDir: string
  groundedHotspots: Array<{
    hotspot: LayerDemoHotspot
    phrase: string
  }>
}) {
  const config = readAutoLabelConfig()
  const segmentationModel = await selectSegmentationModel(
    input.autoLabelInput.segmentationProvider ?? config.segmentationProvider,
  )
  if (!segmentationModel) {
    return {
      modelId: "unavailable",
      masks: [] as SegmentationMask[],
      warnings: ["segmentation_model_unavailable"],
    }
  }

  const outputDir = path.join(input.pageDir, "masks")
  await mkdir(outputDir, { recursive: true })
  const adapter = createSegmentationAdapterForModel(segmentationModel, config)
  try {
    const masks = await adapter.segment({
      pageId: input.autoLabelInput.pageId,
      imagePath: input.imagePath,
      imageUrl: input.autoLabelInput.imageUrl,
      imageWidth: input.autoLabelInput.imageWidth,
      imageHeight: input.autoLabelInput.imageHeight,
      hotspots: input.groundedHotspots.map((item) => ({
        id: item.hotspot.id,
        phrase: item.phrase,
        box: item.hotspot.grounding?.bbox ?? item.hotspot.bbox,
      })),
      model: segmentationModel,
      outputDir,
    })
    return {
      modelId: segmentationModel.id,
      masks,
      warnings: [] as string[],
    }
  } catch (error) {
    return {
      modelId: segmentationModel.id,
      masks: [] as SegmentationMask[],
      warnings: [
        `segmentation_failed:${
          error instanceof Error ? error.message : String(error)
        }`,
      ],
    }
  }
}

export async function runAutoLabelEngine(input: AutoLabelInput): Promise<AutoLabelOutput> {
  const startedAt = Date.now()
  const config = readAutoLabelConfig()
  if (!config.enabled) return disabledOutput(input, Date.now() - startedAt)

  const cached = await readReusableAutoLabelCache({ ...input, config })
  if (cached) return cached

  const warnings: string[] = []
  const { pageDir, imagePath } = await writeAutoLabelSourceImage({
    pageId: input.pageId,
    buffer: input.imageBuffer,
    mediaType: input.imageMediaType,
    workspaceDir: config.workspaceDir,
  })
  await mkdir(resolveProjectPath(config.workspaceDir), { recursive: true })

  const groundingModel = await selectGroundingModel(
    input.groundingProvider ?? config.groundingProvider,
  )
  if (!groundingModel) warnings.push("grounding_model_unavailable")

  const limitedHotspots = input.hotspots.slice(0, config.maxHotspots).map(bboxOnlyHotspot)
  if (!limitedHotspots.length) {
    const diagnostics = buildAutoLabelDiagnostics({
      config,
      hotspots: [],
      groundingProvider: groundingModel?.id ?? "gpt_vision_bbox",
      segmentationProvider: "not_requested",
      durationMs: Date.now() - startedAt,
      warnings: [...warnings, "no_hotspots_to_autolabel"],
    })
    return {
      hotspots: [],
      diagnostics,
    }
  }

  const groundedHotspots: Array<{ hotspot: LayerDemoHotspot; phrase: string }> = []
  const groundings = await detectGroundings({
    ...input,
    hotspots: limitedHotspots,
    imagePath,
    pageDir,
    model: groundingModel,
    warnings,
  })

  for (const hotspot of limitedHotspots) {
    const grounding = groundings.get(hotspot.id) ?? null

    if (grounding) {
      warnings.push(...grounding.warnings.map((item) => `${hotspot.id}:${item}`))
      hotspot.bbox = grounding.candidate.bbox
      hotspot.grounding = {
        phrase: grounding.phrase,
        bbox: grounding.candidate.bbox,
        confidence: grounding.candidate.confidence,
        source: grounding.candidate.source,
        rawLabel: grounding.candidate.rawLabel,
      }
      groundedHotspots.push({ hotspot, phrase: grounding.phrase })
    } else {
      hotspot.status = "grounding_failed"
      hotspot.fallbackReason = "grounding_failed"
      groundedHotspots.push({ hotspot, phrase: hotspot.groundingPhrase })
    }
  }

  const segmentation = await segmentMasks({
    autoLabelInput: input,
    imagePath,
    pageDir,
    groundedHotspots,
  })
  warnings.push(...segmentation.warnings)
  const masksById = new Map(segmentation.masks.map((mask) => [mask.hotspotId, mask]))

  const hotspots: LayerDemoHotspot[] = []
  for (const item of groundedHotspots) {
    const mask = masksById.get(item.hotspot.id)
    if (!mask) {
      hotspots.push({
        ...item.hotspot,
        status: item.hotspot.status === "grounding_failed" ? "grounding_failed" : "bbox_only",
        fallbackReason:
          item.hotspot.fallbackReason ??
          (item.hotspot.status === "grounding_failed"
            ? "grounding_failed"
            : "mask_not_returned"),
      })
      continue
    }

    const quality = evaluateMaskQuality({
      areaRatio: mask.areaRatio,
      maskBox: mask.bbox,
      groundingBox: item.hotspot.grounding?.bbox ?? item.hotspot.bbox,
      componentCount: mask.componentCount,
      bboxCoverage: mask.bboxCoverage,
      edgeTouchRatio: mask.edgeTouchRatio,
      config,
    })
    if (!quality.accepted) {
      warnings.push(`${item.hotspot.id}:${quality.rejectionReason ?? "mask_rejected"}`)
      hotspots.push({
        ...item.hotspot,
        status: "mask_failed",
        fallbackReason: quality.rejectionReason ?? "mask_rejected",
      })
      continue
    }

    const persisted = await persistMaskAsset({
      pageId: input.pageId,
      hotspotId: item.hotspot.id,
      maskPath: mask.maskPath,
      cutoutPath: mask.cutoutPath,
      maskDirectorySegments: input.storage?.maskDirectorySegments,
      cutoutDirectorySegments: input.storage?.cutoutDirectorySegments,
    }).catch((error) => {
      warnings.push(
        `${item.hotspot.id}:mask_storage_failed:${
          error instanceof Error ? error.message : String(error)
        }`,
      )
      return null
    })

    if (!persisted) {
      hotspots.push({
        ...item.hotspot,
        status: "mask_failed",
        fallbackReason: "mask_storage_failed",
      })
      continue
    }

    hotspots.push({
      ...item.hotspot,
      mask: {
        maskUrl: persisted.maskUrl,
        ...(persisted.cutoutUrl ? { cutoutUrl: persisted.cutoutUrl } : {}),
        width: input.imageWidth,
        height: input.imageHeight,
        areaRatio: mask.areaRatio,
        score: mask.score,
        bbox: mask.bbox,
        contour: normalizeContour(mask.contour, mask.bbox),
        bboxCoverage: quality.bboxCoverage,
        edgeTouchRatio: quality.edgeTouchRatio,
        componentCount: quality.componentCount,
        quality: {
          accepted: quality.accepted,
          ...(quality.rejectionReason ? { rejectionReason: quality.rejectionReason } : {}),
        },
        source: mask.source,
        postprocess: {
          blurRadius: config.maskBlurRadius,
          dilatePixels: config.maskDilatePixels,
          erodePixels: config.maskErodePixels,
          minComponentArea: config.maskMinComponentArea,
        },
      },
      source: "grounded_sam_mask",
      status: "mask_generated",
    })
  }

  const diagnostics = buildAutoLabelDiagnostics({
    config,
    hotspots,
    groundingProvider: groundingModel?.id ?? "gpt_vision_bbox",
    segmentationProvider: segmentation.modelId,
    durationMs: Date.now() - startedAt,
    warnings,
  })

  await persistAutoLabelMetadata({
    pageId: input.pageId,
    directorySegments: input.storage?.metadataDirectorySegments,
    data: {
      cache: {
        imageWidth: input.imageWidth,
        imageHeight: input.imageHeight,
        maskPostprocess: postprocessSignature(config),
      },
      diagnostics,
      hotspots: hotspots.map((hotspot) => ({
        id: hotspot.id,
        bbox: hotspot.bbox,
        fallbackReason: hotspot.fallbackReason,
        source: hotspot.source,
        status: hotspot.status,
        mask: hotspot.mask,
        grounding: hotspot.grounding,
      })),
    },
  }).catch(() => undefined)

  return {
    hotspots,
    diagnostics,
  }
}
