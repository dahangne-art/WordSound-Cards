import { readFile, mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

const repoRoot = process.cwd()
const envPath = path.join(repoRoot, ".env.local")
const outputDir = path.join(repoRoot, "public", "ip-concepts")
const DEFAULT_REFERENCE_PATH =
  "F:/wx-history‘/xwechat_files/wxid_sgpililwiq3o22_b6e2/temp/RWTemp/2026-04/8d551a0760f5978bf09b21950283e5b8/9fb956c251312c9cf974e2720ac63bfa.png"

function readCliArgs(argv) {
  let referencePath = DEFAULT_REFERENCE_PATH
  let referencePathSet = false
  const requestedAssetIds = []

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (!arg) continue

    if (arg === "--asset" || arg === "--assets") {
      const value = argv[index + 1]
      if (value) {
        requestedAssetIds.push(
          ...value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        )
      }
      index += 1
      continue
    }

    if (arg.startsWith("--asset=") || arg.startsWith("--assets=")) {
      const value = arg.slice(arg.indexOf("=") + 1)
      requestedAssetIds.push(
        ...value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      )
      continue
    }

    if (!arg.startsWith("--") && !referencePathSet) {
      referencePath = arg
      referencePathSet = true
    }
  }

  return {
    referencePath,
    requestedAssetIds: Array.from(new Set(requestedAssetIds)),
  }
}

const { referencePath, requestedAssetIds } = readCliArgs(process.argv.slice(2))

const COMMON_CHARACTER_SPEC = [
  "Use the provided reference image as the strict mascot identity reference.",
  "Keep the same IP identity: an orange rounded flashcard body, a large cream-white face panel, circular black eyeglasses, cute black oval eyes, a small smile, dark brown mitten hands, chunky brown shoes, and teal/green layered cards behind the body.",
  "Keep the educational pencil and card-making feeling.",
  "Style: polished 3D soft toy mascot illustration, clean UI-friendly silhouette, warm orange/cream/teal palette, soft studio lighting.",
  "Background: pure off-white or transparent-looking, no dark vignette, no busy scenery.",
  "No readable text, no watermark, no logo, no extra characters.",
].join("\n")

const ASSETS = [
  {
    id: "ip-home-hero-assistant",
    placement: "首页首屏 / 生成区右侧",
    prompt:
      "Asset for homepage hero. Pose: standing slightly angled, waving with one hand and holding a large yellow-orange pencil in the other. Friendly teacher-assistant expression. It should feel like it is inviting the user to type a topic and generate a word card.",
  },
  {
    id: "ip-generating-loading",
    placement: "生成中状态 / 进度面板",
    prompt:
      "Asset for generation-loading state. Pose: focused and energetic, using a yellow-orange pencil like a magic wand, with a few small golden sparkles and one tiny floating blank card. It should communicate that a teaching card is being generated.",
  },
  {
    id: "ip-empty-state-card",
    placement: "空状态：历史为空 / Logo 为空 / 控制台为空",
    prompt:
      "Asset for quiet empty states. Pose: calm and encouraging, holding a blank cream card toward the viewer with both hands. It should be visually gentle and not distract from the empty-state action button.",
  },
  {
    id: "ip-login-welcome-peek",
    placement: "登录 / 注册页",
    prompt:
      "Asset for login/register welcome. Composition: the mascot peeks from behind the right edge of a simple rounded cream login-card shape, one hand waving. Compact, friendly, suitable beside or behind a login form.",
  },
  {
    id: "ip-vip-membership",
    placement: "会员中心 / VIP 卡片",
    prompt:
      "Asset for VIP membership card. Pose: confident and happy, wearing a small tasteful golden crown above the card body and holding a premium badge or ticket shape without readable letters. Cute but slightly premium.",
  },
  {
    id: "ip-recharge-credits",
    placement: "充值页 / 充值预估卡片",
    prompt:
      "Asset for credits recharge. Pose: cheerful, holding a small stack of orange/gold credit tokens and a blank receipt card, suggesting topping up credits to keep generating images. Compact for a card corner.",
  },
  {
    id: "ip-invitation-gift",
    placement: "邀请页 / 邀请说明卡片",
    prompt:
      "Asset for invitation sharing page. Pose: warm and generous, holding a small wrapped gift box and a blank invitation card, with one hand gesturing to share. It should feel like inviting a teacher friend and receiving credits, not like payments or VIP membership.",
  },
  {
    id: "ip-audio-card-announcement",
    placement: "首页弹框 / 网站播放音频功能提醒",
    prompt:
      "Asset for a homepage announcement modal. The mascot should be beside a clean browser window mockup showing a large word-card image area and simple audio playback controls (play button, sound waves, progress bar) with no readable text. Pose: excited but polished, pointing at the browser audio card feature with one hand while holding the yellow-orange pencil in the other. Composition should feel like a premium feature announcement, suitable for a rounded modal hero image.",
  },
]

function parseEnvValue(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

async function loadDotEnvLocal() {
  const raw = await readFile(envPath, "utf8").catch(() => "")
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const index = trimmed.indexOf("=")
    if (index <= 0) continue

    const key = trimmed.slice(0, index).trim()
    const value = parseEnvValue(trimmed.slice(index + 1))
    if (key && process.env[key] === undefined) {
      process.env[key] = value
    }
  }
}

function readEnv(...names) {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return null
}

function stripTrailingSlash(value) {
  return value.replace(/\/+$/, "")
}

function openAiCompatibleChatUrl(baseUrl) {
  const normalized = stripTrailingSlash(baseUrl)
  return normalized.endsWith("/v1")
    ? `${normalized}/chat/completions`
    : `${normalized}/v1/chat/completions`
}

function openAiCompatibleImagesUrl(baseUrl) {
  const normalized = stripTrailingSlash(baseUrl)
  return normalized.endsWith("/v1")
    ? `${normalized}/images/generations`
    : `${normalized}/v1/images/generations`
}

function geminiGenerateContentUrl(baseUrl, model) {
  const normalized = stripTrailingSlash(baseUrl)
  const origin = normalized.endsWith("/v1") ? normalized.slice(0, -3) : normalized
  return `${origin}/v1beta/models/${encodeURIComponent(model)}:generateContent`
}

function timeoutMs() {
  const parsed = Number.parseInt(
    readEnv("ITHNIK_IMAGE_TIMEOUT_MS", "NEWAPI_IMAGE_TIMEOUT_MS", "OPENAI_IMAGE_TIMEOUT_MS", "FLX_IMAGE_TIMEOUT_MS") ??
      "",
    10,
  )
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300_000
}

function mediaTypeFromPath(filePath) {
  const lower = filePath.toLowerCase()
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg"
  if (lower.endsWith(".webp")) return "image/webp"
  return "image/png"
}

async function fileToDataUrl(filePath) {
  const buffer = await readFile(filePath)
  const mediaType = mediaTypeFromPath(filePath)
  return {
    mediaType,
    dataUrl: `data:${mediaType};base64,${buffer.toString("base64")}`,
    base64: buffer.toString("base64"),
  }
}

function tryParseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function readRecord(input, ...pathParts) {
  let current = input
  for (const part of pathParts) {
    if (typeof part === "number") {
      if (!Array.isArray(current)) return null
      current = current[part]
      continue
    }
    if (!current || typeof current !== "object") return null
    current = current[part]
  }
  return current
}

function extractAssistantTexts(data) {
  const texts = []
  const choices = readRecord(data, "choices")
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const content = readRecord(choice, "message", "content")
      if (typeof content === "string" && content.trim()) texts.push(content.trim())
      if (Array.isArray(content)) {
        const text = content
          .map((item) => (item && typeof item.text === "string" ? item.text : ""))
          .filter(Boolean)
          .join("\n")
          .trim()
        if (text) texts.push(text)
      }
    }
  }

  const candidates = readRecord(data, "candidates")
  if (Array.isArray(candidates)) {
    for (const candidate of candidates) {
      const parts = readRecord(candidate, "content", "parts")
      if (!Array.isArray(parts)) continue
      const text = parts
        .map((part) => (part && typeof part.text === "string" ? part.text : ""))
        .filter(Boolean)
        .join("\n")
        .trim()
      if (text) texts.push(text)
    }
  }

  return texts
}

function extractImageUrls(data) {
  const images = []
  const seen = new Set()

  function add(value) {
    if (typeof value !== "string") return
    const normalized = value.trim()
    if (!normalized || seen.has(normalized)) return
    seen.add(normalized)
    images.push(normalized)
  }

  function addBase64(value, mediaType = "image/png") {
    if (typeof value !== "string" || !value.trim()) return
    add(`data:${mediaType};base64,${value.trim()}`)
  }

  function addImageRecord(record) {
    if (!record || typeof record !== "object") return
    add(record.url)
    addBase64(record.b64_json, record.mediaType ?? "image/png")
    addBase64(record.b64Json, record.mediaType ?? "image/png")
  }

  for (const collection of [readRecord(data, "data"), readRecord(data, "images")]) {
    if (Array.isArray(collection)) {
      for (const item of collection) addImageRecord(item)
    }
  }

  const choices = readRecord(data, "choices")
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const messageImages = readRecord(choice, "message", "images")
      if (Array.isArray(messageImages)) {
        for (const item of messageImages) addImageRecord(item)
      }
    }
  }

  const candidates = readRecord(data, "candidates")
  if (Array.isArray(candidates)) {
    for (const candidate of candidates) {
      const parts = readRecord(candidate, "content", "parts")
      if (!Array.isArray(parts)) continue
      for (const part of parts) {
        const inline = part?.inlineData ?? part?.inline_data
        if (inline?.data) {
          addBase64(inline.data, inline.mimeType ?? inline.mime_type ?? "image/png")
        }
      }
    }
  }

  const files = readRecord(data, "files")
  if (Array.isArray(files)) {
    for (const file of files) {
      addBase64(file?.base64, file?.mediaType ?? "image/png")
    }
  }

  for (const text of extractAssistantTexts(data)) {
    for (const match of text.matchAll(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=_-]+/gi)) {
      add(match[0])
    }
    for (const match of text.matchAll(/!\[[^\]]*]\((https?:\/\/[^)\s]+)\)/g)) {
      add(match[1])
    }
    for (const match of text.matchAll(/https?:\/\/\S+/g)) {
      add(match[0]?.replace(/[),.;]+$/, ""))
    }
  }

  return images
}

function extractErrorMessage(data, fallback) {
  if (!data || typeof data !== "object") return fallback
  const direct = data.error?.message ?? data.message ?? data.error
  if (typeof direct === "string" && direct.trim()) return direct.trim()
  return fallback
}

async function postJson({ endpoint, apiKey, body }) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs()),
  })

  const requestId =
    response.headers.get("x-oneapi-request-id") ?? response.headers.get("x-request-id")
  const contentType = response.headers.get("content-type") ?? ""
  const raw = await response.text()
  const parsed = contentType.includes("json") ? tryParseJson(raw) : tryParseJson(raw)

  if (!response.ok) {
    throw new Error(
      `${response.status} ${extractErrorMessage(parsed, response.statusText)}${
        requestId ? ` (${requestId})` : ""
      }`,
    )
  }

  const images = extractImageUrls(parsed ?? raw)
  if (!images.length) {
    throw new Error(`response contained no image${requestId ? ` (${requestId})` : ""}`)
  }

  return {
    imageUrl: images[0],
    requestId,
  }
}

function buildPrompt(asset) {
  return [
    COMMON_CHARACTER_SPEC,
    asset.prompt,
    "Final image requirements: square 1:1 composition, centered full-body or upper-body mascot with generous padding, no cropped hands or feet, no UI screenshot, no mockup text.",
  ].join("\n\n")
}

async function callIthnikGeminiNative(asset, reference) {
  const apiKey = readEnv(
    "ITHNIK_GEMINI_IMAGE_API_KEY",
    "ITHNIK_IMAGE_API_KEY",
    "ITHNIK_API_KEY",
    "NEWAPI_API_KEY",
  )
  const baseUrl = readEnv("ITHNIK_BASE_URL", "NEWAPI_BASE_URL")
  const model = readEnv(
    "ITHNIK_GEMINI_IMAGE_MODEL",
    "ITHNIK_NANOBANANA_IMAGE_MODEL",
    "NEWAPI_GEMINI_IMAGE_MODEL",
  )
  if (!apiKey || !baseUrl || !model) {
    throw new Error("missing Gemini image env")
  }

  return postJson({
    endpoint: geminiGenerateContentUrl(baseUrl, model),
    apiKey,
    body: {
      model,
      contents: [
        {
          parts: [
            { text: buildPrompt(asset) },
            {
              inlineData: {
                mimeType: reference.mediaType,
                data: reference.base64,
              },
            },
          ],
        },
      ],
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: buildPrompt(asset) },
            { type: "image_url", image_url: { url: reference.dataUrl } },
          ],
        },
      ],
      stream: false,
      aspectRatio: "1:1",
      aspect_ratio: "1:1",
      size: "1024x1024",
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
      },
      config: {
        responseModalities: ["TEXT", "IMAGE"],
      },
    },
  })
}

async function callIthnikChatReference(asset, reference, provider) {
  const imageProvider = provider === "gemini" ? "GEMINI" : "OPENAI"
  const apiKey =
    provider === "gemini"
      ? readEnv(
          "ITHNIK_GEMINI_IMAGE_API_KEY",
          "ITHNIK_IMAGE_API_KEY",
          "ITHNIK_API_KEY",
          "NEWAPI_API_KEY",
        )
      : readEnv(
          "ITHNIK_OPENAI_IMAGE_API_KEY",
          "ITHNIK_IMAGE_API_KEY",
          "ITHNIK_API_KEY",
          "NEWAPI_API_KEY",
        )
  const baseUrl = readEnv("ITHNIK_BASE_URL", "NEWAPI_BASE_URL")
  const model =
    provider === "gemini"
      ? readEnv(
          "ITHNIK_GEMINI_IMAGE_MODEL",
          "ITHNIK_NANOBANANA_IMAGE_MODEL",
          "NEWAPI_GEMINI_IMAGE_MODEL",
        )
      : readEnv("ITHNIK_OPENAI_IMAGE_MODEL", "NEWAPI_OPENAI_IMAGE_MODEL")
  if (!apiKey || !baseUrl || !model) {
    throw new Error(`missing ${imageProvider} chat image env`)
  }

  return postJson({
    endpoint: openAiCompatibleChatUrl(baseUrl),
    apiKey,
    body: {
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: buildPrompt(asset) },
            { type: "image_url", image_url: { url: reference.dataUrl } },
          ],
        },
      ],
      stream: false,
      aspectRatio: "1:1",
      aspect_ratio: "1:1",
      size: "1024x1024",
    },
  })
}

async function callOpenAiImageGateway(asset, gateway) {
  const apiKey =
    gateway === "flx"
      ? readEnv("FLX_IMAGE_API_KEY")
      : readEnv("OPENAI_IMAGE_API_KEY", "GPT_IMAGE_API_KEY")
  const baseUrl =
    gateway === "flx"
      ? readEnv("FLX_IMAGE_BASE_URL") ?? "https://flxapi.cc/v1"
      : readEnv("OPENAI_IMAGE_BASE_URL", "GPT_IMAGE_BASE_URL")
  const model =
    gateway === "flx"
      ? readEnv("FLX_IMAGE_MODEL") ?? "gpt-image-2"
      : readEnv("OPENAI_IMAGE_MODEL", "GPT_IMAGE_MODEL") ?? "gpt-image-2"
  if (!apiKey || !baseUrl || !model) {
    throw new Error(`missing ${gateway} image env`)
  }

  return postJson({
    endpoint: openAiCompatibleImagesUrl(baseUrl),
    apiKey,
    body: {
      model,
      prompt: buildPrompt(asset),
      size: "1024x1024",
    },
  })
}

async function callJusticeWonderful(asset) {
  const endpoint = readEnv("PRIMARY_IMAGE_API_URL")
  if (!endpoint) throw new Error("missing PRIMARY_IMAGE_API_URL")

  const response = await fetch(stripTrailingSlash(endpoint), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: buildPrompt(asset),
      aspectRatio: "1:1",
      aspect_ratio: "1:1",
      size: "1024x1024",
    }),
    signal: AbortSignal.timeout(timeoutMs()),
  })

  const contentType = response.headers.get("content-type") ?? ""
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!response.ok) {
    throw new Error(`${response.status} ${buffer.toString("utf8").slice(0, 180)}`)
  }

  if (contentType.startsWith("image/")) {
    return {
      imageUrl: `data:${contentType};base64,${buffer.toString("base64")}`,
      requestId: response.headers.get("x-request-id"),
    }
  }

  const parsed = tryParseJson(buffer.toString("utf8"))
  const images = extractImageUrls(parsed)
  if (!images.length) throw new Error("response contained no image")
  return {
    imageUrl: images[0],
    requestId: response.headers.get("x-request-id"),
  }
}

function imageExtension(mediaType) {
  if (mediaType.includes("jpeg") || mediaType.includes("jpg")) return "jpg"
  if (mediaType.includes("webp")) return "webp"
  if (mediaType.includes("svg")) return "svg"
  return "png"
}

async function saveImage(imageUrl, assetId) {
  let mediaType = "image/png"
  let buffer

  const dataUrlMatch = imageUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (dataUrlMatch) {
    mediaType = dataUrlMatch[1] ?? "image/png"
    buffer = Buffer.from(dataUrlMatch[2] ?? "", "base64")
  } else {
    const response = await fetch(imageUrl, {
      signal: AbortSignal.timeout(timeoutMs()),
    })
    if (!response.ok) {
      throw new Error(`image download failed: ${response.status}`)
    }
    mediaType = response.headers.get("content-type") ?? mediaType
    buffer = Buffer.from(await response.arrayBuffer())
  }

  const ext = imageExtension(mediaType)
  const filePath = path.join(outputDir, `${assetId}.${ext}`)
  await writeFile(filePath, buffer)
  return {
    filePath,
    publicPath: `/ip-concepts/${assetId}.${ext}`,
    mediaType,
  }
}

async function readExistingManifest(manifestPath) {
  const raw = await readFile(manifestPath, "utf8").catch(() => "")
  if (!raw) return null
  const parsed = tryParseJson(raw)
  return parsed && typeof parsed === "object" ? parsed : null
}

function mergeManifestAssets(existingAssets, generatedAssets) {
  const generatedIds = new Set(generatedAssets.map((asset) => asset.id))
  return [
    ...(Array.isArray(existingAssets)
      ? existingAssets.filter((asset) => !generatedIds.has(asset?.id))
      : []),
    ...generatedAssets,
  ]
}

async function generateAsset(asset, reference) {
  const candidates = [
    ["ithnik_gemini_native_reference", () => callIthnikGeminiNative(asset, reference)],
    ["ithnik_gemini_chat_reference", () => callIthnikChatReference(asset, reference, "gemini")],
    ["ithnik_openai_chat_reference", () => callIthnikChatReference(asset, reference, "openai")],
    ["openai_image_gateway_text", () => callOpenAiImageGateway(asset, "openai")],
    ["justicewonderful_text", () => callJusticeWonderful(asset)],
    ["flx_image_gateway_text", () => callOpenAiImageGateway(asset, "flx")],
  ]

  const attempts = []
  for (const [name, run] of candidates) {
    const startedAt = Date.now()
    try {
      console.log(`[${asset.id}] trying ${name}`)
      const result = await run()
      const saved = await saveImage(result.imageUrl, asset.id)
      attempts.push({
        name,
        ok: true,
        durationMs: Date.now() - startedAt,
        requestId: result.requestId,
      })
      console.log(`[${asset.id}] saved ${saved.publicPath} via ${name}`)
      return {
        id: asset.id,
        placement: asset.placement,
        ...saved,
        source: name,
        requestId: result.requestId,
        attempts,
      }
    } catch (error) {
      attempts.push({
        name,
        ok: false,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      console.warn(`[${asset.id}] ${name} failed: ${attempts.at(-1).error}`)
    }
  }

  throw new Error(`${asset.id} failed across all project image providers`)
}

async function main() {
  await loadDotEnvLocal()
  await mkdir(outputDir, { recursive: true })
  const reference = await fileToDataUrl(referencePath)
  const generated = []
  const targetAssets = requestedAssetIds.length
    ? ASSETS.filter((asset) => requestedAssetIds.includes(asset.id))
    : ASSETS
  const missingAssetIds = requestedAssetIds.filter(
    (assetId) => !ASSETS.some((asset) => asset.id === assetId),
  )

  if (missingAssetIds.length) {
    throw new Error(`unknown asset id(s): ${missingAssetIds.join(", ")}`)
  }

  for (const asset of targetAssets) {
    generated.push(await generateAsset(asset, reference))
  }

  const manifestPath = path.join(outputDir, "manifest.json")
  const existingManifest = requestedAssetIds.length
    ? await readExistingManifest(manifestPath)
    : null
  const assets = requestedAssetIds.length
    ? mergeManifestAssets(existingManifest?.assets, generated)
    : generated

  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        referencePath,
        assets,
      },
      null,
      2,
    ),
  )

  console.log(JSON.stringify({ manifestPath, assets: generated }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
