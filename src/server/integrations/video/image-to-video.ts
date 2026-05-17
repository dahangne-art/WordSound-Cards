import "server-only"

import {
  downloadKlingVideo,
  submitKlingImageToVideo,
  waitForKlingVideo,
} from "@/src/server/integrations/video/kling-client"
import { KlingConfigError, readKlingConfig } from "@/src/server/integrations/video/kling-auth"
import {
  downloadWanVideo,
  readWanConfig,
  submitWanImageToVideo,
  waitForWanVideo,
  WanConfigError,
} from "@/src/server/integrations/video/wan-client"
import {
  downloadSeedanceVideo,
  readSeedanceConfig,
  SeedanceConfigError,
  submitSeedanceImageToVideo,
  waitForSeedanceVideo,
} from "@/src/server/integrations/video/seedance-client"
import type { LayerDemoTransition } from "@/types/layer-demo"

export type ImageToVideoProvider = Extract<
  LayerDemoTransition["provider"],
  "wan" | "kling" | "seedance"
>

export type ImageToVideoInput = {
  startImageUrl: string
  endImageUrl: string
  prompt: string
  outputPath: string
  publicUrl?: string
  duration?: number
  preferredProvider?: ImageToVideoProvider
}

export type ImageToVideoError = Error & {
  exposeMessage?: string
}

function normalizeProvider(value: string | undefined): ImageToVideoProvider {
  if (value === "kling") return "kling"
  if (value === "seedance") return "seedance"
  return "wan"
}

export function readPreferredImageToVideoProvider(): ImageToVideoProvider {
  return normalizeProvider(process.env.LAYER_DEMO_VIDEO_PROVIDER || process.env.OPENFLIPBOOK_VIDEO_PROVIDER)
}

function providerOrder(preferred: ImageToVideoProvider) {
  const rawOrder = (
    process.env.LAYER_DEMO_VIDEO_PROVIDER_ORDER ??
    process.env.OPENFLIPBOOK_VIDEO_PROVIDER_ORDER ??
    ""
  )
    .split(",")
    .map((value) => normalizeProvider(value.trim()))
    .filter(Boolean)
  const configured = Array.from(new Set(rawOrder))
  if (configured.length) {
    return configured as ImageToVideoProvider[]
  }
  if (preferred === "kling") return ["kling", "wan", "seedance"] as const
  if (preferred === "seedance") return ["seedance", "wan", "kling"] as const
  return ["wan", "kling", "seedance"] as const
}

async function generateWithWan(input: ImageToVideoInput) {
  const config = readWanConfig()
  const submitted = await submitWanImageToVideo({
    startImageUrl: input.startImageUrl,
    endImageUrl: input.endImageUrl,
    prompt: input.prompt,
    duration: input.duration ?? config.duration,
  })
  const task = await waitForWanVideo(submitted.taskId, {
    timeoutMs: config.timeoutMs,
    pollIntervalMs: config.pollIntervalMs,
  })
  if (!task.videoUrl) {
    throw new Error("wan_missing_video_url")
  }
  await downloadWanVideo(task.videoUrl, input.outputPath)
  return {
    provider: "wan" as const,
    taskId: submitted.taskId,
    remoteVideoUrl: task.videoUrl,
    videoUrl: input.publicUrl ?? input.outputPath,
    outputPath: input.outputPath,
  }
}

async function generateWithKling(input: ImageToVideoInput) {
  const config = readKlingConfig()
  const submitted = await submitKlingImageToVideo({
    startImageUrl: input.startImageUrl,
    endImageUrl: input.endImageUrl,
    prompt: input.prompt,
    duration: input.duration ?? config.duration,
    mode: config.mode,
  })
  const task = await waitForKlingVideo(submitted.taskId, {
    timeoutMs: config.timeoutMs,
    pollIntervalMs: config.pollIntervalMs,
    baseUrl: submitted.baseUrl,
  })
  if (!task.videoUrl) {
    throw new Error("kling_missing_video_url")
  }
  await downloadKlingVideo(task.videoUrl, input.outputPath)
  return {
    provider: "kling" as const,
    taskId: submitted.taskId,
    remoteVideoUrl: task.videoUrl,
    videoUrl: input.publicUrl ?? input.outputPath,
    outputPath: input.outputPath,
  }
}

async function generateWithSeedance(input: ImageToVideoInput) {
  const config = readSeedanceConfig()
  const submitted = await submitSeedanceImageToVideo({
    startImageUrl: input.startImageUrl,
    endImageUrl: input.endImageUrl,
    prompt: input.prompt,
    duration: input.duration ?? config.duration,
  })
  const task = await waitForSeedanceVideo(submitted.taskId, {
    timeoutMs: config.timeoutMs,
    pollIntervalMs: config.pollIntervalMs,
  })
  if (!task.videoUrl) {
    throw new Error("seedance_missing_video_url")
  }
  await downloadSeedanceVideo(task.videoUrl, input.outputPath)
  return {
    provider: "seedance" as const,
    taskId: submitted.taskId,
    remoteVideoUrl: task.videoUrl,
    videoUrl: input.publicUrl ?? input.outputPath,
    outputPath: input.outputPath,
  }
}

function exposeMessage(error: unknown) {
  if (
    error instanceof WanConfigError ||
    error instanceof KlingConfigError ||
    error instanceof SeedanceConfigError
  ) {
    return error.exposeMessage
  }
  return error instanceof Error && "exposeMessage" in error
    ? String((error as ImageToVideoError).exposeMessage)
    : error instanceof Error
      ? error.message
      : "image_to_video_failed"
}

export async function generateImageToVideo(input: ImageToVideoInput) {
  const preferredProvider = input.preferredProvider ?? readPreferredImageToVideoProvider()
  const errors: string[] = []
  for (const provider of providerOrder(preferredProvider)) {
    try {
      if (provider === "wan") return await generateWithWan(input)
      if (provider === "seedance") return await generateWithSeedance(input)
      return await generateWithKling(input)
    } catch (error) {
      errors.push(`${provider}:${exposeMessage(error).slice(0, 160)}`)
      const isMissingConfig =
        error instanceof WanConfigError ||
        error instanceof KlingConfigError ||
        error instanceof SeedanceConfigError
      if (!isMissingConfig && provider === preferredProvider) {
        continue
      }
    }
  }
  throw new Error(errors.join("; ") || "image_to_video_failed")
}
