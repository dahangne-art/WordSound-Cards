import "server-only"

import { access, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig, resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import { normalizeBox } from "@/src/server/autolabel/bbox-fusion"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import type {
  GroundingAdapter,
  GroundingCandidate,
} from "@/src/server/autolabel/autolabel-types"
import type { LayerDemoBox } from "@/types/layer-demo"

async function fileExists(filePath: string) {
  return access(resolveProjectPath(filePath)).then(
    () => true,
    () => false,
  )
}

function parseBox(value: unknown): LayerDemoBox | null {
  if (!value || typeof value !== "object") return null
  const record = value as Partial<Record<keyof LayerDemoBox, unknown>>
  if (
    typeof record.x !== "number" ||
    typeof record.y !== "number" ||
    typeof record.w !== "number" ||
    typeof record.h !== "number"
  ) {
    return null
  }
  return normalizeBox({ x: record.x, y: record.y, w: record.w, h: record.h })
}

function compactLog(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 500)
}

function parseCandidates(input: {
  phrase: string
  results?: Array<{ bbox?: unknown; confidence?: unknown; label?: unknown }>
}): GroundingCandidate[] {
  const candidates: GroundingCandidate[] = []
  for (const item of input.results ?? []) {
    const bbox = parseBox(item.bbox)
    if (!bbox || typeof item.confidence !== "number") continue
    candidates.push({
      phrase: input.phrase,
      bbox,
      confidence: item.confidence,
      source: "grounding_dino",
      rawLabel: typeof item.label === "string" ? item.label : undefined,
    })
  }
  return candidates.sort((a, b) => b.confidence - a.confidence)
}

function workerFailureMessage(result: Awaited<ReturnType<typeof runPythonWorker>>) {
  const details = [
    result.error,
    result.exitCode === undefined || result.exitCode === null
      ? ""
      : `exit_${result.exitCode}`,
    compactLog(result.stderr),
    compactLog(result.stdout),
  ].filter(Boolean)
  return `grounding_dino_worker_failed:${details.join(":")}`
}

export function createGroundingDinoAdapter(): GroundingAdapter {
  return {
    id: "grounding_dino_swin_t",
    kind: "grounding",
    async isAvailable() {
      const config = readAutoLabelConfig()
      const packageResult = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "-c",
          "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('groundingdino') else 1)",
        ],
        timeoutMs: 15_000,
      })
      return (
        packageResult.ok &&
        (await fileExists("models/grounding-dino/groundingdino_swint_ogc.pth")) &&
        (await fileExists("models/grounding-dino/GroundingDINO_SwinT_OGC.py"))
      )
    },
    async detectBatch(input) {
      if (!(await this.isAvailable())) return new Map()
      const config = readAutoLabelConfig()
      const workDir = input.pageDir ?? resolveProjectPath(config.workspaceDir)
      const inputPath = path.join(workDir, "grounding-dino-batch-input.json")
      const outputPath = path.join(workDir, "grounding-dino-batch-output.json")
      await writeFile(
        inputPath,
        JSON.stringify(
          {
            imagePath: input.imagePath,
            checkpointPath: "models/grounding-dino/groundingdino_swint_ogc.pth",
            configPath: "models/grounding-dino/GroundingDINO_SwinT_OGC.py",
            items: input.items.map((item) => ({
              id: item.hotspot.id,
              phrase: item.phrase.primary,
              aliases: item.phrase.aliases,
            })),
          },
          null,
          2,
        ),
        "utf8",
      )
      const result = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "scripts/autolabel/grounding_dino_detect.py",
          "--input",
          path.relative(process.cwd(), inputPath).replace(/\\/g, "/"),
          "--output",
          path.relative(process.cwd(), outputPath).replace(/\\/g, "/"),
        ],
        timeoutMs: config.timeoutMs,
      })
      if (!result.ok) {
        throw new Error(workerFailureMessage(result))
      }
      const data = JSON.parse(await readFile(outputPath, "utf8")) as {
        batchResults?: Record<
          string,
          {
            results?: Array<{ bbox?: unknown; confidence?: unknown; label?: unknown }>
            warnings?: string[]
          }
        >
        warnings?: string[]
      }
      if (data.warnings?.length) {
        throw new Error(`grounding_dino_failed:${data.warnings.join("|")}`)
      }
      const phrasesById = new Map(
        input.items.map((item) => [item.hotspot.id, item.phrase.primary]),
      )
      const output = new Map<string, GroundingCandidate[]>()
      for (const [id, item] of Object.entries(data.batchResults ?? {})) {
        output.set(
          id,
          parseCandidates({
            phrase: phrasesById.get(id) ?? "object",
            results: item.results,
          }),
        )
      }
      return output
    },
    async detect(input) {
      if (!(await this.isAvailable())) return []
      const config = readAutoLabelConfig()
      const workDir = input.pageDir ?? resolveProjectPath(config.workspaceDir)
      const inputPath = path.join(workDir, `${input.hotspot.id}-grounding-dino-input.json`)
      const outputPath = path.join(workDir, `${input.hotspot.id}-grounding-dino-output.json`)
      await writeFile(
        inputPath,
        JSON.stringify(
          {
            imagePath: input.imagePath,
            phrase: input.phrase.primary,
            aliases: input.phrase.aliases,
            checkpointPath: "models/grounding-dino/groundingdino_swint_ogc.pth",
            configPath: "models/grounding-dino/GroundingDINO_SwinT_OGC.py",
          },
          null,
          2,
        ),
        "utf8",
      )
      const result = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "scripts/autolabel/grounding_dino_detect.py",
          "--input",
          path.relative(process.cwd(), inputPath).replace(/\\/g, "/"),
          "--output",
          path.relative(process.cwd(), outputPath).replace(/\\/g, "/"),
        ],
        timeoutMs: config.timeoutMs,
      })
      if (!result.ok) {
        throw new Error(workerFailureMessage(result))
      }
      const data = JSON.parse(await readFile(outputPath, "utf8")) as {
        results?: Array<{ bbox?: unknown; confidence?: unknown; label?: unknown }>
        warnings?: string[]
      }
      if (data.warnings?.length && !(data.results ?? []).length) {
        throw new Error(`grounding_dino_failed:${data.warnings.join("|")}`)
      }
      const candidates = parseCandidates({
        phrase: input.phrase.primary,
        results: data.results,
      })
      if (!candidates.length) {
        throw new Error("grounding_dino_empty_results")
      }
      return candidates
    },
  }
}
