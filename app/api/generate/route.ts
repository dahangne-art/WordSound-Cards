import { STYLE_OPTIONS } from "@/lib/data"
import { DEFAULT_IMAGE_PROVIDER } from "@/lib/packages"
import {
  createNewApiChatCompletion,
  extractImageUrl,
  getNewApiImageModel,
  getNewApiImageTimeoutMs,
  NewApiError,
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

function formatProviderError(message: string, provider: ImageProvider) {
  if (message.includes("No available channel")) {
    return provider === "jimeng"
      ? "即梦通道当前不可用，请稍后再试或先切换 Gemini"
      : "Gemini 通道当前不可用，请稍后再试"
  }

  if (message.includes("超时")) {
    return "图片生成超时，请稍后重试"
  }

  if (message.includes("no access")) {
    return "当前 API Key 还没有开通这个模型权限"
  }

  return "图片生成失败，请稍后再试"
}

export async function POST(req: Request) {
  let selectedProvider: ImageProvider = DEFAULT_IMAGE_PROVIDER

  try {
    const { scene, style, provider } = (await req.json()) as {
      scene?: ExpandedScene
      style?: CardStyle
      provider?: ImageProvider
    }

    if (!scene || !scene.words?.length) {
      return Response.json({ error: "缺少场景数据" }, { status: 400 })
    }

    selectedProvider = provider ?? DEFAULT_IMAGE_PROVIDER
    const model = getNewApiImageModel(selectedProvider)
    const prompt = buildImagePrompt(scene, style ?? "scene")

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
      console.error("[newapi] generate missing image:", {
        requestId,
        provider: selectedProvider,
        model,
        data,
      })

      return Response.json(
        { error: "模型已响应，但没有返回图片链接" },
        { status: 502 },
      )
    }

    const result: GenerateImageResponse = {
      imageUrl,
      requestId,
      provider: selectedProvider,
      model,
      warning: null,
    }

    return Response.json(result)
  } catch (err) {
    if (err instanceof NewApiError) {
      console.error("[newapi] generate upstream error:", {
        message: err.message,
        status: err.status,
        requestId: err.requestId,
        details: err.details,
      })

      return Response.json(
        {
          error: formatProviderError(err.message, selectedProvider),
        },
        { status: 502 },
      )
    }

    console.error("[newapi] generate error:", err)
    return Response.json(
      { error: "图片生成失败，请稍后再试" },
      { status: 500 },
    )
  }
}
