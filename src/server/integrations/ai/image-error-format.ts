import type { ImageProvider } from "@/types/generator"

export const PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE = "生成失败"

export function formatProviderError(
  _message: string,
  _provider: ImageProvider,
) {
  return PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE
}

export function sanitizePublicGenerationErrorMessage(message?: string | null) {
  return message ? PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE : null
}

export function getPublicGenerationErrorMessage(_error: unknown) {
  return PUBLIC_IMAGE_GENERATION_ERROR_MESSAGE
}
