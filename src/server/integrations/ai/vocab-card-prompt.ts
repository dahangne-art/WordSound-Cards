import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  IMAGE_ASPECT_RATIO_OPTIONS,
  STYLE_OPTIONS,
} from "@/lib/data"
import type {
  CardStyle,
  ExpandedScene,
  ImageAspectRatio,
} from "@/types/generator"

export function buildVocabularyCardImagePrompt(
  data: ExpandedScene,
  style: CardStyle,
  aspectRatio: ImageAspectRatio = DEFAULT_IMAGE_ASPECT_RATIO,
) {
  const styleOpt =
    STYLE_OPTIONS.find((item) => item.id === style) ?? STYLE_OPTIONS[0]
  const aspectRatioOpt =
    IMAGE_ASPECT_RATIO_OPTIONS.find((item) => item.id === aspectRatio) ??
    IMAGE_ASPECT_RATIO_OPTIONS[0]

  const wordLines = data.words
    .map((word) => `- "${word.en}" ${word.ipa} / 中文: ${word.zh}`)
    .join("\n")
  const aspectRatioInstruction =
    aspectRatio === "auto"
      ? "FINAL CANVAS REQUIREMENT: Choose the most suitable final aspect ratio based on the scene, object distribution, and label readability. Spelling of English words and IPA must match exactly what is listed above."
      : `FINAL CANVAS REQUIREMENT: The final output image MUST be an exact ${aspectRatio} canvas (${aspectRatioOpt.prompt}). Respect this as a hard requirement before all composition choices. Spelling of English words and IPA must match exactly what is listed above.`

  return [
    aspectRatioInstruction,
    `Create one educational vocabulary card image on a ${aspectRatioOpt.prompt}. Scene: ${data.scene.en}. ${data.scene.description}`,
    `Style direction: ${styleOpt.direction}.`,
    `The illustration fills the canvas safely within the selected aspect ratio. Around it, white rounded rectangle label bubbles with subtle drop shadow point to the objects they describe with thin dark lines.`,
    `Each label contains EXACTLY three lines, centered, in this order:`,
    `line 1 - the English word in bold (lowercase), line 2 - IPA in square brackets in a lighter weight, line 3 - Chinese translation.`,
    `Render ALL of the following labels, placed near their matching object, without overlapping each other:`,
    wordLines,
    `Typography: crisp, highly legible sans-serif; no decorative fonts; no extra text anywhere except inside the labels; no watermarks, no signatures, no page borders.`,
    `Colors: limited warm neutral palette with one accent color; clean off-white background outside the illustration area.`,
    aspectRatioInstruction,
  ].join("\n\n")
}
