import type { ImageProvider } from "@/types/generator"
import { isOpenSourceSingleUserMode } from "@/src/server/config/local-app-settings"

export const PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE =
  "因模型官方使用人数太多失败，非网站因素导致，请稍后再试，十分抱歉"

function readLocalUpstreamError(error: unknown) {
  if (!isOpenSourceSingleUserMode()) return null

  const attempts = (error as { attempts?: Array<{ error?: unknown }> })?.attempts
  const upstreamError = Array.isArray(attempts)
    ? [...attempts]
        .reverse()
        .map((attempt) => attempt.error)
        .find((message) => typeof message === "string" && message.trim())
    : null

  if (typeof upstreamError === "string") {
    return upstreamError.trim()
  }

  if (error instanceof Error && error.message && error.message !== "生成失败") {
    return error.message
  }

  return null
}

export function formatProviderError(
  message: string,
  _provider: ImageProvider,
) {
  if (isOpenSourceSingleUserMode() && message.trim()) return message.trim()
  return PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE
}

export function sanitizePublicGenerationErrorMessage(message?: string | null) {
  if (isOpenSourceSingleUserMode()) return message?.trim() || null
  return message ? PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE : null
}

export function getPublicGenerationErrorMessage(error: unknown) {
  const localMessage = readLocalUpstreamError(error)
  if (localMessage) return localMessage

  return PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE
}
