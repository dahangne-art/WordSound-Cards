import "server-only"

import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig, resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import type {
  SegmentWorkerInput,
  SegmentWorkerOutput,
  SegmentationAdapter,
  SegmentationMask,
} from "@/src/server/autolabel/autolabel-types"

async function fileExists(filePath: string) {
  return access(resolveProjectPath(filePath)).then(
    () => true,
    () => false,
  )
}

function parseWorkerOutput(value: unknown): SegmentWorkerOutput {
  const data = value as Partial<SegmentWorkerOutput> | null
  const rawResults = Array.isArray(data?.results) ? data.results : []
  const parseContour = (value: unknown) =>
    Array.isArray(value)
      ? value
          .map((point) => point as { x?: unknown; y?: unknown })
          .filter(
            (point): point is { x: number; y: number } =>
              typeof point.x === "number" &&
              Number.isFinite(point.x) &&
              typeof point.y === "number" &&
              Number.isFinite(point.y),
          )
      : undefined
  const results: SegmentationMask[] = rawResults
    .map((item) => item as Partial<SegmentationMask>)
    .filter(
      (item): item is SegmentationMask =>
        typeof item.hotspotId === "string" &&
        typeof item.maskPath === "string" &&
        typeof item.areaRatio === "number" &&
        typeof item.source === "string" &&
        typeof item.durationMs === "number",
    )
    .map((item) => {
      const contour = parseContour(item.contour)
      return {
        ...item,
        ...(contour && contour.length >= 3 ? { contour } : {}),
      }
    })
  return {
    results,
    warnings: Array.isArray(data?.warnings)
      ? data.warnings.filter((item): item is string => typeof item === "string")
      : [],
    durationMs:
      typeof data?.durationMs === "number" && Number.isFinite(data.durationMs)
        ? data.durationMs
        : 0,
  }
}

export function createSam2LocalAdapter(): SegmentationAdapter {
  return {
    id: "sam2_hiera_tiny",
    kind: "segmentation",
    async isAvailable() {
      const config = readAutoLabelConfig()
      const result = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "-c",
          "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('sam2') else 1)",
        ],
        timeoutMs: 15_000,
      })
      return (
        result.ok &&
        (await fileExists("models/sam2/sam2.1_hiera_tiny.pt")) &&
        (await fileExists("models/sam2/sam2.1_hiera_t.yaml"))
      )
    },
    async segment(input) {
      const config = readAutoLabelConfig()
      const pageDir = path.join(resolveProjectPath(config.workspaceDir), input.pageId)
      await mkdir(pageDir, { recursive: true })
      const workerInputPath = path.join(pageDir, "segment-input.json")
      const workerOutputPath = path.join(pageDir, "segment-output.json")
      const workerInput: SegmentWorkerInput = {
        imagePath: path.relative(process.cwd(), input.imagePath).replace(/\\/g, "/"),
        imageWidth: input.imageWidth,
        imageHeight: input.imageHeight,
        device: "cpu",
        model: {
          id: input.model.id,
          checkpointPath: input.model.checkpointPath ?? "",
          modelType: input.model.modelType ?? "hiera_tiny",
          configPath: input.model.configPath,
        },
        hotspots: input.hotspots,
        postprocess: {
          blurRadius: config.maskBlurRadius,
          dilatePixels: config.maskDilatePixels,
          erodePixels: config.maskErodePixels,
          minComponentArea: config.maskMinComponentArea,
          alpha: config.maskAlpha,
        },
        outputDir: path.relative(process.cwd(), input.outputDir).replace(/\\/g, "/"),
      }
      await writeFile(workerInputPath, JSON.stringify(workerInput, null, 2), "utf8")
      const result = await runPythonWorker<SegmentWorkerOutput>({
        pythonPath: config.pythonPath,
        args: [
          "scripts/autolabel/sam_segment.py",
          "--input",
          path.relative(process.cwd(), workerInputPath).replace(/\\/g, "/"),
          "--output",
          path.relative(process.cwd(), workerOutputPath).replace(/\\/g, "/"),
        ],
        timeoutMs: config.timeoutMs,
      })
      if (!result.ok) {
        throw new Error(result.error || "sam2_worker_failed")
      }
      const output = parseWorkerOutput(JSON.parse(await readFile(workerOutputPath, "utf8")))
      return output.results
    },
  }
}
