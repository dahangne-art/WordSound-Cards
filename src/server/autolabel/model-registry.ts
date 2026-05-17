import "server-only"

import { access } from "node:fs/promises"
import * as z from "zod"

import { readAutoLabelConfig, resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import type {
  AutoLabelModelAvailability,
  AutoLabelModelRegistry,
  AutoLabelModelStatus,
} from "@/src/server/autolabel/autolabel-types"

const modelSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["grounding", "segmentation"]),
  runtime: z.enum(["node", "python", "http"]),
  enabled: z.boolean(),
  priority: z.number(),
  requiresGpu: z.boolean().optional(),
  checkpointPath: z.string().optional(),
  configPath: z.string().optional(),
  modelType: z.string().optional(),
  modelName: z.string().optional(),
  endpointEnv: z.string().optional(),
})

const registrySchema = z.object({
  grounding: z.array(modelSchema),
  segmentation: z.array(modelSchema),
})

async function fileExists(filePath: string) {
  return access(resolveProjectPath(filePath)).then(
    () => true,
    () => false,
  )
}

async function isPythonPackageAvailable(pythonPath: string, moduleName: string) {
  const { runPythonWorker } = await import("@/src/server/autolabel/python-worker")
  const result = await runPythonWorker({
    pythonPath,
    args: [
      "-c",
      `import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('${moduleName}') else 1)`,
    ],
    timeoutMs: 15_000,
  })
  return result.ok
}

function packageNameForModel(id: string) {
  if (id === "sam_vit_b") return "segment_anything"
  if (id === "mobile_sam") return "mobile_sam"
  if (id === "sam2_hiera_tiny") return "sam2"
  if (id === "florence2_base") return "transformers"
  if (id === "grounding_dino_swin_t") return "groundingdino"
  return null
}

async function checkModelAvailability(
  model: AutoLabelModelRegistry["grounding"][number],
): Promise<AutoLabelModelAvailability> {
  const config = readAutoLabelConfig()
  if (!model.enabled) {
    return { ...model, available: false, reason: "disabled" }
  }
  if (model.runtime === "node") {
    return { ...model, available: true }
  }
  if (model.runtime === "http") {
    const endpoint = model.endpointEnv ? process.env[model.endpointEnv]?.trim() : ""
    return endpoint
      ? { ...model, available: true }
      : { ...model, available: false, reason: "missing_endpoint" }
  }
  if (model.checkpointPath && !(await fileExists(model.checkpointPath))) {
    return { ...model, available: false, reason: "missing_checkpoint" }
  }
  if (model.configPath && !(await fileExists(model.configPath))) {
    return { ...model, available: false, reason: "missing_config" }
  }
  const moduleName = packageNameForModel(model.id)
  if (moduleName && !(await isPythonPackageAvailable(config.pythonPath, moduleName))) {
    return { ...model, available: false, reason: "missing_package" }
  }
  return { ...model, available: true }
}

export async function loadModelRegistry(): Promise<AutoLabelModelRegistry> {
  const config = readAutoLabelConfig()
  const path = resolveProjectPath(config.registryPath)
  try {
    const raw = await import("node:fs/promises").then((fs) => fs.readFile(path, "utf8"))
    return registrySchema.parse(JSON.parse(raw))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`AutoLabel model registry not found: ${config.registryPath}`)
    }
    if (error instanceof z.ZodError) {
      throw new Error(`AutoLabel model registry schema invalid: ${error.issues[0]?.path.join(".") ?? "root"}`)
    }
    if (error instanceof SyntaxError) {
      throw new Error("AutoLabel model registry JSON is invalid")
    }
    throw error
  }
}

export async function getModelStatus(): Promise<AutoLabelModelStatus> {
  let registry: AutoLabelModelRegistry
  try {
    registry = await loadModelRegistry()
  } catch (error) {
    const reason = error instanceof Error ? error.message : "model_registry_error"
    return {
      grounding: [
        {
          id: "model_registry",
          type: "grounding",
          runtime: "node",
          enabled: false,
          priority: 0,
          available: false,
          reason,
        },
      ],
      segmentation: [
        {
          id: "model_registry",
          type: "segmentation",
          runtime: "node",
          enabled: false,
          priority: 0,
          available: false,
          reason,
        },
      ],
    }
  }
  return {
    grounding: await Promise.all(
      registry.grounding.map((model) => checkModelAvailability(model)),
    ),
    segmentation: await Promise.all(
      registry.segmentation.map((model) => checkModelAvailability(model)),
    ),
  }
}

export async function selectSegmentationModel(provider: string) {
  const config = readAutoLabelConfig()
  const status = await getModelStatus()
  const candidates = status.segmentation
    .filter((model) => model.available)
    .filter((model) => provider === "auto" || model.id === provider)
    .filter((model) => config.mode !== "local" || model.runtime !== "http")
    .filter((model) => config.mode !== "remote" || model.runtime === "http")
    .sort((a, b) => b.priority - a.priority)
  return candidates[0] ?? null
}

export async function selectGroundingModel(provider: string) {
  const config = readAutoLabelConfig()
  const status = await getModelStatus()
  const candidates = status.grounding
    .filter((model) => model.available)
    .filter((model) => provider === "auto" || model.id === provider)
    .filter((model) => config.mode !== "local" || model.runtime !== "http")
    .filter((model) => config.mode !== "remote" || model.runtime === "http")
    .sort((a, b) => b.priority - a.priority)
  return candidates[0] ?? null
}
