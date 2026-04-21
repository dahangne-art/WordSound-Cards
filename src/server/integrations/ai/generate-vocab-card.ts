import { STYLE_OPTIONS } from "@/lib/data"
import {
  NewApiError,
  createNewApiChatCompletion,
  extractImageUrl,
  getNewApiImageModel,
  getNewApiImageTimeoutMs,
} from "@/lib/newapi"
import type {
  CardStyle,
  ExpandedScene,
  GenerateImageResponse,
  ImageProvider,
} from "@/types/generator"

function buildImagePrompt(data: ExpandedScene, style: CardStyle): string {
  const styleOpt =
    STYLE_OPTIONS.find((item) => item.id === style) ?? STYLE_OPTIONS[0]

  const wordLines = data.words
    .map((word) => `- "${word.en}" ${word.ipa} / 中文: ${word.zh}`)
    .join("\n")

  return [
    `A single educational vocabulary poster in a 16:9 landscape composition (wide). Scene: ${data.scene.en}. ${data.scene.description}`,
    `Style direction: ${styleOpt.direction}.`,
    `The illustration fills the canvas. Around it, white rounded rectangle label bubbles with subtle drop shadow point to the objects they describe with thin dark lines.`,
    `Each label contains EXACTLY three lines, centered, in this order:`,
    `line 1 — the English word in bold (lowercase), line 2 — IPA in square brackets in a lighter weight, line 3 — Chinese translation.`,
    `Render ALL of the following labels, placed near their matching object, without overlapping each other:`,
    wordLines,
    `Typography: crisp, highly legible sans-serif; no decorative fonts; no extra text anywhere except inside the labels; no watermarks, no signatures, no page borders.`,
    `Colors: limited warm neutral palette with one accent color; clean off-white background outside the illustration area.`,
    `Very important: spelling of English words and IPA must match exactly what is listed above.`,
  ].join("\n\n")
}

export async function generateVocabularyCardImage(input: {
  scene: ExpandedScene
  style: CardStyle
  provider: ImageProvider
}): Promise<GenerateImageResponse> {
  const model = getNewApiImageModel(input.provider)
  const prompt = buildImagePrompt(input.scene, input.style)

  const { data, requestId } = await createNewApiChatCompletion({
    model,
    timeoutMs: getNewApiImageTimeoutMs(),
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
  })

  const imageUrl = extractImageUrl(data)
  if (!imageUrl) {
    throw new NewApiError("模型已响应，但没有返回图片链接", {
      status: 502,
      requestId,
      details: data,
    })
  }

  return {
    imageUrl,
    requestId,
    provider: input.provider,
    model,
    warning: null,
  }
}
