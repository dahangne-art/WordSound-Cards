import "server-only"

import path from "node:path"

import type { AutoLabelConfig, AutoLabelMode } from "@/src/server/autolabel/autolabel-types"

const DEFAULT_TIMEOUT_MS = 600_000
const DEFAULT_MAX_HOTSPOTS = 6

function readEnv(name: string, fallback = "") {
  const value = process.env[name]?.trim()
  return value || fallback
}

function readBoolean(name: string, fallback: boolean) {
  const value = process.env[name]?.trim().toLowerCase()
  if (!value) return fallback
  if (["1", "true", "yes", "on", "enabled"].includes(value)) return true
  if (["0", "false", "no", "off", "disabled"].includes(value)) return false
  return fallback
}

function readInteger(name: string, fallback: number) {
  const value = Number.parseInt(process.env[name] ?? "", 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function readFloat(name: string, fallback: number) {
  const value = Number.parseFloat(process.env[name] ?? "")
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

function readMode(): AutoLabelMode {
  const value = readEnv("AUTOLABEL_MODE", "hybrid").toLowerCase()
  if (value === "local" || value === "remote" || value === "hybrid") return value
  return "hybrid"
}

function normalizePath(value: string) {
  return value.replace(/\\/g, "/")
}

export function readAutoLabelConfig(): AutoLabelConfig {
  const workspaceDir = readEnv("AUTOLABEL_WORKSPACE_DIR", ".next/autolabel")
  return {
    enabled: readBoolean("AUTOLABEL_ENABLED", true),
    mode: readMode(),
    pythonPath: normalizePath(
      readEnv("AUTOLABEL_PYTHON_PATH", ".venv-autolabel/Scripts/python.exe"),
    ),
    registryPath: normalizePath(
      readEnv("AUTOLABEL_MODEL_REGISTRY_PATH", "scripts/autolabel/models.json"),
    ),
    timeoutMs: readInteger("AUTOLABEL_TIMEOUT_MS", DEFAULT_TIMEOUT_MS),
    maxHotspots: Math.max(
      1,
      Math.min(8, readInteger("AUTOLABEL_MAX_HOTSPOTS", DEFAULT_MAX_HOTSPOTS)),
    ),
    workspaceDir: normalizePath(workspaceDir),
    groundingProvider: readEnv("AUTOLABEL_GROUNDING_PROVIDER", "auto"),
    groundingMinConfidence: readFloat("AUTOLABEL_GROUNDING_MIN_CONFIDENCE", 0.25),
    segmentationProvider: readEnv("AUTOLABEL_SEGMENTATION_PROVIDER", "auto"),
    segmentationMinAreaRatio: readFloat(
      "AUTOLABEL_SEGMENTATION_MIN_AREA_RATIO",
      0.002,
    ),
    segmentationMaxAreaRatio: readFloat(
      "AUTOLABEL_SEGMENTATION_MAX_AREA_RATIO",
      0.35,
    ),
    maskDilatePixels: readInteger("AUTOLABEL_MASK_DILATE_PIXELS", 2),
    maskErodePixels: readInteger("AUTOLABEL_MASK_ERODE_PIXELS", 0),
    maskBlurRadius: readInteger("AUTOLABEL_MASK_BLUR_RADIUS", 1),
    maskMinComponentArea: readInteger("AUTOLABEL_MASK_MIN_COMPONENT_AREA", 64),
    maskAlpha: Math.min(1, readFloat("AUTOLABEL_MASK_ALPHA", 0.42)),
    remoteGroundingUrl: readEnv("AUTOLABEL_REMOTE_GROUNDING_URL"),
    remoteGroundingApiKey: readEnv("AUTOLABEL_REMOTE_GROUNDING_API_KEY"),
    remoteSamUrl: readEnv("AUTOLABEL_REMOTE_SAM_URL"),
    remoteSamApiKey: readEnv("AUTOLABEL_REMOTE_SAM_API_KEY"),
  }
}

export function resolveProjectPath(relativeOrAbsolute: string) {
  if (path.isAbsolute(relativeOrAbsolute)) return relativeOrAbsolute
  return path.join(process.cwd(), relativeOrAbsolute)
}
