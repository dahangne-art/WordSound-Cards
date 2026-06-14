import "server-only"

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import { z } from "zod"

import {
  LOCAL_DEFAULT_TEXT_BASE_URL,
  LOCAL_DEFAULT_TEXT_MODEL,
} from "@/src/server/config/local-setup-defaults"

const booleanTrueValues = new Set(["1", "true", "yes", "on", "enabled"])

const runtimeSettingsSchema = z.object({
  ai: z.object({
    baseUrl: z.string().trim().min(1),
    apiKey: z.string().trim().min(1),
    imageModel: z.string().trim().min(1).default("gpt-image-2"),
    textBaseUrl: z.string().trim().optional(),
    textApiKey: z.string().trim().optional(),
    textModel: z.string().trim().optional(),
  }),
  app: z
    .object({
      publicBaseUrl: z.string().trim().optional(),
    })
    .optional(),
  storage: z
    .object({
      provider: z.literal("local").default("local"),
      bucket: z.string().trim().optional(),
      region: z.string().trim().optional(),
      accessKeyId: z.string().trim().optional(),
      secretAccessKey: z.string().trim().optional(),
      publicBaseUrl: z.string().trim().optional(),
    })
    .optional(),
  updatedAt: z.string().optional(),
})

export type LocalAppSettings = z.infer<typeof runtimeSettingsSchema>

const IMAGE_BASE_URL_ENV_NAMES = new Set([
  "FLX_IMAGE_BASE_URL",
  "GPT_IMAGE_BASE_URL",
  "ITHNIK_BASE_URL",
  "LAYER_DEMO_IMAGE_BASE_URL",
  "LAYER_DEMO_LOOP_VISION_BASE_URL",
  "LAYER_DEMO_VISION_BASE_URL",
  "LOCAL_OPENAI_IMAGE_BASE_URL",
  "NEWAPI_BASE_URL",
  "OPENAI_IMAGE_BASE_URL",
  "OPENFLIPBOOK_IMAGE_BASE_URL",
  "PYTN_IMAGE_BASE_URL",
])

const IMAGE_API_KEY_ENV_NAMES = new Set([
  "FLX_IMAGE_API_KEY",
  "GPT_IMAGE_API_KEY",
  "ITHNIK_API_KEY",
  "ITHNIK_GEMINI_IMAGE_API_KEY",
  "ITHNIK_IMAGE_API_KEY",
  "ITHNIK_OPENAI_IMAGE_API_KEY",
  "LAYER_DEMO_IMAGE_API_KEY",
  "LAYER_DEMO_LOOP_VISION_API_KEY",
  "LAYER_DEMO_VISION_API_KEY",
  "LOCAL_OPENAI_IMAGE_API_KEY",
  "NEWAPI_API_KEY",
  "OPENAI_IMAGE_API_KEY",
  "OPENFLIPBOOK_IMAGE_API_KEY",
  "PYTN_IMAGE_FALLBACK_API_KEY",
  "PYTN_IMAGE_PRIMARY_API_KEY",
])

const IMAGE_MODEL_ENV_NAMES = new Set([
  "FLX_IMAGE_MODEL",
  "GPT_IMAGE_MODEL",
  "ITHNIK_DEDICATED_NANOBANANA_IMAGE_MODEL",
  "ITHNIK_DEDICATED_OPENAI_IMAGE_MODEL",
  "ITHNIK_GEMINI_IMAGE_MODEL",
  "ITHNIK_LEGACY_NANOBANANA_IMAGE_MODEL",
  "ITHNIK_LEGACY_OPENAI_IMAGE_MODEL",
  "ITHNIK_NANOBANANA_IMAGE_MODEL",
  "ITHNIK_OPENAI_IMAGE_MODEL",
  "LAYER_DEMO_IMAGE_MODEL",
  "LAYER_DEMO_LOOP_VISION_MODEL",
  "LAYER_DEMO_VISION_MODEL",
  "LOCAL_OPENAI_IMAGE_MODEL",
  "NEWAPI_GEMINI_IMAGE_MODEL",
  "NEWAPI_OPENAI_IMAGE_MODEL",
  "OPENAI_IMAGE_MODEL",
  "OPENFLIPBOOK_IMAGE_MODEL",
  "PYTN_IMAGE_MODEL",
])

const TEXT_BASE_URL_ENV_NAMES = new Set([
  "DEEPSEEK_BASE_URL",
  "ITHNIK_TEXT_BASE_URL",
])

const TEXT_API_KEY_ENV_NAMES = new Set([
  "DEEPSEEK_API_KEY",
  "ITHNIK_TEXT_API_KEY",
])

const TEXT_MODEL_ENV_NAMES = new Set([
  "ITHNIK_DEEPSEEK_TEXT_MODEL",
  "ITHNIK_TEXT_MODEL",
  "NEWAPI_DEEPSEEK_TEXT_MODEL",
])

function normalizeBoolean(value?: string | null) {
  return booleanTrueValues.has(value?.trim().toLowerCase() ?? "")
}

export function isOpenSourceSingleUserMode() {
  return normalizeBoolean(process.env.OPEN_SOURCE_SINGLE_USER)
}

export function getLocalAppDataDir() {
  return path.resolve(
    process.cwd(),
    process.env.LOCAL_APP_DATA_DIR?.trim() || "data",
  )
}

export function getLocalAppSettingsPath() {
  return path.resolve(
    process.cwd(),
    process.env.LOCAL_APP_SETTINGS_PATH?.trim() ||
      path.join(getLocalAppDataDir(), "app-settings.json"),
  )
}

export function readLocalAppSettings(): LocalAppSettings | null {
  const settingsPath = getLocalAppSettingsPath()
  if (!existsSync(settingsPath)) return null

  try {
    const parsed = JSON.parse(readFileSync(settingsPath, "utf8")) as unknown
    return runtimeSettingsSchema.parse(parsed)
  } catch (error) {
    console.warn("[local-app] invalid app settings file:", {
      settingsPath,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

export function isLocalAppConfigured() {
  if (!isOpenSourceSingleUserMode()) return true
  return Boolean(readLocalAppSettings())
}

export function saveLocalAppSettings(
  input: Omit<LocalAppSettings, "updatedAt">,
) {
  const settings = runtimeSettingsSchema.parse({
    ...input,
    updatedAt: new Date().toISOString(),
  })
  const settingsPath = getLocalAppSettingsPath()
  mkdirSync(path.dirname(settingsPath), { recursive: true })
  writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, {
    mode: 0o600,
  })
  return settings
}

export function getLocalSetupStatus() {
  const settings = readLocalAppSettings()
  return {
    localMode: isOpenSourceSingleUserMode(),
    configured: Boolean(settings),
    settings: settings
      ? {
          ai: {
            baseUrl: settings.ai.baseUrl,
            hasApiKey: Boolean(settings.ai.apiKey),
            imageModel: settings.ai.imageModel,
            textBaseUrl: settings.ai.textBaseUrl || LOCAL_DEFAULT_TEXT_BASE_URL,
            hasTextApiKey: Boolean(settings.ai.textApiKey),
            textModel: settings.ai.textModel ?? LOCAL_DEFAULT_TEXT_MODEL,
          },
          app: settings.app ?? null,
          storage: settings.storage
            ? {
                provider: settings.storage.provider,
                bucket: settings.storage.bucket ?? null,
                region: settings.storage.region ?? null,
                hasAccessKeyId: Boolean(settings.storage.accessKeyId),
                hasSecretAccessKey: Boolean(settings.storage.secretAccessKey),
                publicBaseUrl: settings.storage.publicBaseUrl ?? null,
              }
            : { provider: "local" as const },
          updatedAt: settings.updatedAt ?? null,
        }
      : null,
  }
}

function readLocalStorageEnv(name: string, _settings: LocalAppSettings) {
  if (name === "STORAGE_PROVIDER") return "local"
  if (
    name === "STORAGE_BUCKET" ||
    name === "STORAGE_REGION" ||
    name === "STORAGE_ACCESS_KEY_ID" ||
    name === "STORAGE_SECRET_ACCESS_KEY" ||
    name === "STORAGE_PUBLIC_BASE_URL"
  ) {
    return ""
  }

  return null
}

export function readLocalRuntimeEnv(name: string) {
  const envValue = process.env[name]?.trim()
  if (!isOpenSourceSingleUserMode()) return null

  const settings = readLocalAppSettings()
  if (!settings) return envValue || null

  if (name === "APP_BASE_URL") {
    return settings.app?.publicBaseUrl ?? envValue ?? null
  }

  const storageValue = readLocalStorageEnv(name, settings)
  if (storageValue !== null) return storageValue

  if (IMAGE_BASE_URL_ENV_NAMES.has(name)) return settings.ai.baseUrl
  if (IMAGE_API_KEY_ENV_NAMES.has(name)) return settings.ai.apiKey
  if (IMAGE_MODEL_ENV_NAMES.has(name)) return settings.ai.imageModel
  if (TEXT_BASE_URL_ENV_NAMES.has(name)) {
    return settings.ai.textBaseUrl || LOCAL_DEFAULT_TEXT_BASE_URL
  }
  if (TEXT_API_KEY_ENV_NAMES.has(name)) {
    return settings.ai.textApiKey || null
  }
  if (TEXT_MODEL_ENV_NAMES.has(name)) {
    return settings.ai.textModel ?? LOCAL_DEFAULT_TEXT_MODEL
  }

  return envValue || null
}

export function readRuntimeEnv(...names: string[]) {
  for (const name of names) {
    const value = readLocalRuntimeEnv(name) ?? process.env[name]?.trim()
    if (value) return value
  }

  return null
}
