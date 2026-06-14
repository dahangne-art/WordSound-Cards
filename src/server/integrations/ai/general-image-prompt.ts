import "server-only"

import type { ImageAspectRatio } from "@/types/generator"

function getAspectRatioInstruction(aspectRatio: ImageAspectRatio) {
  if (aspectRatio === "auto") {
    return "Use the most natural aspect ratio for the requested image."
  }

  return `Compose the image for a ${aspectRatio} aspect ratio.`
}

export function buildGeneralImagePrompt(input: {
  prompt: string
  aspectRatio: ImageAspectRatio
  stylePreset?: string | null
}) {
  return [
    "Create a polished, production-ready image from the user's prompt.",
    getAspectRatioInstruction(input.aspectRatio),
    input.stylePreset ? `Style preset: ${input.stylePreset}` : null,
    "Respect the subject, composition, language, text requirements, and visual style explicitly requested by the user.",
    "Do not add unrelated logos, watermarks, UI chrome, signatures, labels, or explanatory text unless the user explicitly asks for them.",
    "Do not convert the request into an English vocabulary card, IPA label sheet, pronunciation card, or educational word-card layout.",
    "User prompt:",
    input.prompt.trim(),
  ]
    .filter(Boolean)
    .join("\n\n")
}
