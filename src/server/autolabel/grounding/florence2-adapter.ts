import "server-only"

import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readAutoLabelConfig, resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import { normalizeBox } from "@/src/server/autolabel/bbox-fusion"
import { runPythonWorker } from "@/src/server/autolabel/python-worker"
import type { GroundingAdapter } from "@/src/server/autolabel/autolabel-types"
import type { LayerDemoBox } from "@/types/layer-demo"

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

export function createFlorence2Adapter(): GroundingAdapter {
  return {
    id: "florence2_base",
    kind: "grounding",
    async isAvailable() {
      const config = readAutoLabelConfig()
      const result = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "-c",
          "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('transformers') else 1)",
        ],
        timeoutMs: 15_000,
      })
      return result.ok
    },
    async detect(input) {
      if (!(await this.isAvailable())) return []
      const config = readAutoLabelConfig()
      const workDir = resolveProjectPath(config.workspaceDir)
      const inputPath = path.join(workDir, `${input.hotspot.id}-florence2-input.json`)
      const outputPath = path.join(workDir, `${input.hotspot.id}-florence2-output.json`)
      await writeFile(
        inputPath,
        JSON.stringify(
          {
            imagePath: input.imagePath,
            phrase: input.phrase.primary,
            modelName: "microsoft/Florence-2-base",
            device: "cpu",
          },
          null,
          2,
        ),
        "utf8",
      )
      const result = await runPythonWorker({
        pythonPath: config.pythonPath,
        args: [
          "scripts/autolabel/florence2_detect.py",
          "--input",
          path.relative(process.cwd(), inputPath).replace(/\\/g, "/"),
          "--output",
          path.relative(process.cwd(), outputPath).replace(/\\/g, "/"),
        ],
        timeoutMs: config.timeoutMs,
      })
      if (!result.ok) return []
      const data = JSON.parse(await readFile(outputPath, "utf8")) as {
        results?: Array<{ bbox?: unknown; confidence?: unknown; label?: unknown }>
      }
      return (data.results ?? [])
        .map((item) => {
          const bbox = parseBox(item.bbox)
          if (!bbox || typeof item.confidence !== "number") return null
          return {
            phrase: input.phrase.primary,
            bbox,
            confidence: item.confidence,
            source: "florence2" as const,
            rawLabel: typeof item.label === "string" ? item.label : undefined,
          }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .sort((a, b) => b.confidence - a.confidence)
    },
  }
}
