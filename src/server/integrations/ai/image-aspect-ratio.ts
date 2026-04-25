import "server-only"

import type { ImageAspectRatio } from "@/types/generator"

type ImageGenerationSize =
  | "1536x864"
  | "864x1536"
  | "1408x1056"
  | "1056x1408"
  | "1536x1024"
  | "1024x1536"
  | "1024x1024"
  | "auto"

export function getImageGenerationSize(
  aspectRatio: ImageAspectRatio,
): ImageGenerationSize {
  return getExactImageGenerationSize(aspectRatio)
}

export function getExactImageGenerationSize(
  aspectRatio: ImageAspectRatio,
): ImageGenerationSize {
  if (aspectRatio === "auto") return "auto"
  if (aspectRatio === "16:9") return "1536x864"
  if (aspectRatio === "9:16") return "864x1536"
  if (aspectRatio === "1:1") return "1024x1024"
  if (aspectRatio === "4:3") return "1408x1056"
  if (aspectRatio === "3:4") return "1056x1408"
  if (aspectRatio === "3:2") return "1536x1024"
  if (aspectRatio === "2:3") return "1024x1536"

  const exhaustive: never = aspectRatio
  return exhaustive
}

export function getImageGenerationNativeParams(aspectRatio: ImageAspectRatio) {
  return getIthnikImageNativeParams(aspectRatio)
}

export function getOpenAi1024ImageNativeParams(aspectRatio: ImageAspectRatio) {
  return {
    size: getExactImageGenerationSize(aspectRatio),
  }
}

export function getIthnikImageNativeParams(aspectRatio: ImageAspectRatio) {
  return {
    aspectRatio,
    aspect_ratio: aspectRatio,
    size: getExactImageGenerationSize(aspectRatio),
  }
}

export function getFreeImageNativeParams(aspectRatio: ImageAspectRatio) {
  return {
    aspectRatio,
    aspect_ratio: aspectRatio,
    size: getExactImageGenerationSize(aspectRatio),
  }
}
