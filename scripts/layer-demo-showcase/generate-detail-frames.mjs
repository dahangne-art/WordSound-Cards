import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import sharp from "sharp"

const ROOT = process.cwd()
const SHOWCASE_DIR = path.join(ROOT, "public", "layer-demo-showcase", "security-tray")
const MOTION_DIR = path.join(SHOWCASE_DIR, "motion")
const DETAIL_DIR = path.join(SHOWCASE_DIR, "detail-frames")
const DEBUG_DIR = path.join(DETAIL_DIR, "debug")
const SUMMARY_PATH = path.join(DETAIL_DIR, "detail-frame-summary.json")
const IMAGE_SIZE = "1536x864"

function readLocalEnv() {
  try {
    return readFileSync(path.join(ROOT, ".env.local"), "utf8")
  } catch {
    return ""
  }
}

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

function loadEnv() {
  const text = readLocalEnv()
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match) process.env[match[1]] = parseEnvValue(match[2])
  }
}

function readEnv(...names) {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return ""
}

function endpoint(baseUrl, route) {
  const normalized = baseUrl.replace(/\/+$/, "")
  return normalized.endsWith("/v1") ? `${normalized}${route}` : `${normalized}/v1${route}`
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"))
  } catch {
    return fallback
  }
}

async function writeJson(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify(data, null, 2), "utf8")
}

function publicUrl(filePath) {
  return `/${path.relative(path.join(ROOT, "public"), filePath).replace(/\\/g, "/")}`
}

function imageDataUrl(filePath) {
  const buffer = readFileSync(filePath)
  return `data:image/png;base64,${buffer.toString("base64")}`
}

function imageBase64(filePath) {
  return readFileSync(filePath).toString("base64")
}

function svgEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function safeFileName(value) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "hotspot"
}

function promptHash(prompt) {
  return createHash("sha1").update(prompt).digest("hex").slice(0, 12)
}

async function createMarkedParentImage(rootPath, hotspot, outputPath) {
  const rootDataUrl = imageDataUrl(rootPath)
  const b = hotspot.mask?.bbox || hotspot.bbox
  const x = b.x * 1536
  const y = b.y * 864
  const w = b.w * 1536
  const h = b.h * 864
  const cx = x + w / 2
  const cy = y + h / 2
  const radius = Math.max(46, Math.min(180, Math.max(w, h) * 0.58))
  const label = svgEscape(`${hotspot.label} / ${hotspot.zhLabel}`)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="864" viewBox="0 0 1536 864">
<image href="${rootDataUrl}" width="1536" height="864"/>
<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius.toFixed(1)}" fill="rgba(239,68,68,0.14)" stroke="#ef4444" stroke-width="10"/>
<rect x="${Math.max(16, Math.min(1320, cx - 120)).toFixed(1)}" y="${Math.max(16, cy - radius - 56).toFixed(1)}" width="240" height="38" rx="8" fill="rgba(255,255,255,0.92)"/>
<text x="${Math.max(28, Math.min(1332, cx - 108)).toFixed(1)}" y="${Math.max(42, cy - radius - 30).toFixed(1)}" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#991b1b">${label}</text>
</svg>`
  await mkdir(path.dirname(outputPath), { recursive: true })
  await sharp(Buffer.from(svg)).png().toFile(outputPath)
  return outputPath
}

function vocabularyText(hotspot) {
  const vocabulary = hotspot.detail?.vocabulary || []
  if (!vocabulary.length) return "- none"
  return vocabulary
    .slice(0, 4)
    .map((item) => {
      const parts = [
        item.word,
        item.zh ? `Chinese: ${item.zh}` : "",
        item.example ? `Example: ${item.example}` : "",
      ].filter(Boolean)
      return `- ${parts.join(" / ")}`
    })
    .join("\n")
}

function buildDetailFramePrompt(parentNode, hotspot) {
  const detailTitle =
    hotspot.detail?.nextPageTitle || hotspot.detail?.title || `${hotspot.label} detail`
  const summary = hotspot.detail?.summary || hotspot.reason || ""
  const useCase = hotspot.detail?.useCase || hotspot.zh
  return [
    "You are continuing an illustrated English-learning flipbook.",
    "",
    "The reference image marks the clicked subject with a red circle. The final image must NOT include the red circle.",
    "The parent page is an airport-security English learning illustration.",
    `Parent scene topic: ${parentNode.userPrompt}`,
    "Parent visual style: warm paper-like educational illustration, clean ink outlines, soft muted colors, simple shapes, teaching-card feel.",
    "",
    "The clicked subject is:",
    `- English label: ${hotspot.label}`,
    `- Chinese label: ${hotspot.zhLabel}`,
    `- Learning title: ${detailTitle}`,
    `- English sentence: ${hotspot.sentence}`,
    `- Chinese explanation: ${hotspot.zh}`,
    `- Use case: ${useCase}`,
    summary ? `- Summary: ${summary}` : "",
    "",
    "Useful vocabulary for callouts:",
    vocabularyText(hotspot),
    "",
    "Generate the next page as a complete new 16:9 illustrated detail page.",
    "Do not crop the parent image. Redraw a new coherent page.",
    "The clicked subject must become the main visual anchor, large and clear, occupying 35%-55% of the canvas.",
    "Keep a small amount of airport-security context, such as a tray, scanner belt, counter, queue sign, or passenger action, but do not let other objects dominate.",
    "",
    "Include inside the image:",
    `- A clear readable title: ${detailTitle}`,
    `- One short readable English sentence: ${hotspot.sentence}`,
    "- 2 to 4 short readable callout labels around the object.",
    "- A visual explanation of how this object is used at airport security.",
    "",
    "Composition requirements:",
    "- The clicked subject must be centered or slightly off-center, not cut off by the edge.",
    "- The page must work as the exact end frame of a first-frame/end-frame video transition.",
    "- Use stable composition, clean silhouettes, clear object boundaries, and enough empty space for future hover masks.",
    "- Text must be large, sparse, and readable; no dense paragraphs.",
    "",
    "Style lock:",
    "- Match the parent page style: warm paper educational illustration, clean line art, same line weight, soft muted colors, not photorealistic.",
    "- Make it feel like the next page of the same illustrated learning book.",
    "",
    "Avoid:",
    "- old masks, red circles, cursor marks, bounding boxes, UI panels, buttons, app chrome, watermarks",
    "- tiny unreadable text, dense paragraphs, unrelated objects, photorealism, collage layout",
    "- putting the clicked subject at the extreme edge",
    "",
    "Output one PNG-style 16:9 image.",
  ]
    .filter(Boolean)
    .join("\n")
}

function parseBase64Image(value) {
  const match = value.match(/^data:([^;]+);base64,(.*)$/)
  return Buffer.from(match ? match[2] : value, "base64")
}

async function downloadImage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(240_000) })
  if (!response.ok) throw new Error(`image_download_failed:${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

async function generateImageRequest(input) {
  const apiKey = readEnv(
    "FLX_IMAGE_API_KEY",
    "LAYER_DEMO_IMAGE_API_KEY",
    "OPENAI_IMAGE_API_KEY",
    "GPT_IMAGE_API_KEY",
  )
  if (!apiKey) throw new Error("missing_env:FLX_IMAGE_API_KEY/LAYER_DEMO_IMAGE_API_KEY")
  const baseUrl = readEnv(
    "FLX_IMAGE_BASE_URL",
    "LAYER_DEMO_IMAGE_BASE_URL",
    "OPENAI_IMAGE_BASE_URL",
    "GPT_IMAGE_BASE_URL",
  ) || "http://flxapi.cc"
  const model =
    readEnv(
      "FLX_IMAGE_MODEL",
      "LAYER_DEMO_IMAGE_MODEL",
      "OPENAI_IMAGE_MODEL",
      "GPT_IMAGE_MODEL",
    ) ||
    "gpt-image-2"
  const timeoutMs = Number.parseInt(
    readEnv(
      "FLX_IMAGE_TIMEOUT_MS",
      "LAYER_DEMO_IMAGE_TIMEOUT_MS",
      "OPENAI_IMAGE_TIMEOUT_MS",
      "GPT_IMAGE_TIMEOUT_MS",
    ) ||
      "300000",
    10,
  )
  const response = await fetch(endpoint(baseUrl, "/images/generations"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input.body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = await response.json().catch(async () => ({ raw: await response.text() }))
  if (!response.ok) {
    throw new Error(`image_generation_http_${response.status}:${JSON.stringify(data).slice(0, 300)}`)
  }
  const first = Array.isArray(data.data) ? data.data[0] : null
  if (typeof first?.b64_json === "string" && first.b64_json.trim()) {
    return {
      buffer: parseBase64Image(first.b64_json),
      model,
      provider: model,
      inputMode: input.inputMode,
    }
  }
  if (typeof first?.url === "string" && first.url.trim()) {
    return {
      buffer: await downloadImage(first.url),
      model,
      provider: model,
      inputMode: input.inputMode,
    }
  }
  throw new Error("image_generation_missing_image")
}

async function generateImage(prompt, imagePaths) {
  const model =
    readEnv(
      "FLX_IMAGE_MODEL",
      "LAYER_DEMO_IMAGE_MODEL",
      "OPENAI_IMAGE_MODEL",
      "GPT_IMAGE_MODEL",
    ) ||
    "gpt-image-2"
  const imageInputs = imagePaths.map((filePath) => imageBase64(filePath))
  if (imageInputs.length) {
    try {
      return await generateImageRequest({
        inputMode: imageInputs.length > 1 ? "image_reference_pair" : "marked_parent_image",
        body: {
          model,
          prompt,
          size: IMAGE_SIZE,
          response_format: "b64_json",
          image: imageInputs.length === 1 ? imageInputs[0] : imageInputs,
        },
      })
    } catch (error) {
      console.warn(
        `image reference request failed, retrying text-only: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
    if (imageInputs.length > 1) {
      try {
        return await generateImageRequest({
          inputMode: "marked_parent_image",
          body: {
            model,
            prompt,
            size: IMAGE_SIZE,
            response_format: "b64_json",
            image: imageInputs[imageInputs.length - 1],
          },
        })
      } catch (error) {
        console.warn(
          `marked parent request failed, retrying text-only: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      }
    }
  }
  return generateImageRequest({
    inputMode: "text_only",
    body: {
      model,
      prompt,
      size: IMAGE_SIZE,
      response_format: "b64_json",
    },
  })
}

async function readOptionalBase64Png(filePath) {
  if (!existsSync(filePath)) return null
  try {
    return {
      path: filePath,
      base64: imageBase64(filePath),
    }
  } catch {
    return null
  }
}

loadEnv()

const args = process.argv.slice(2)
const force = args.includes("--force")
const targetIds = args.filter((arg) => !arg.startsWith("--"))

await mkdir(DETAIL_DIR, { recursive: true })
await mkdir(DEBUG_DIR, { recursive: true })

const showcase = JSON.parse(
  await readFile(path.join(SHOWCASE_DIR, "showcase-session.json"), "utf8"),
)
const rootNode = showcase.session.nodes[showcase.session.rootNodeId]
const rootPath = path.join(MOTION_DIR, "root.png")
const summary = await readJson(SUMMARY_PATH, {
  version: 1,
  provider:
    readEnv(
      "FLX_IMAGE_MODEL",
      "LAYER_DEMO_IMAGE_MODEL",
      "OPENAI_IMAGE_MODEL",
      "GPT_IMAGE_MODEL",
    ) || "gpt-image-2",
  rootImageUrl: "/layer-demo-showcase/security-tray/motion/root.png",
  items: {},
  deprecated: {
    legacyMotionDetails: "public/layer-demo-showcase/security-tray/motion/*-detail.png",
    legacyLoopVideos: "public/layer-demo-showcase/security-tray/motion/*-loop.mp4",
    legacyUsage:
      "Deprecated fallback assets only. Formal showcase detail frames come from detail-frames/*.png.",
  },
})

const hotspots = rootNode.hotspots.filter(
  (hotspot) => !targetIds.length || targetIds.includes(hotspot.id),
)

for (const hotspot of hotspots) {
  const stem = safeFileName(hotspot.id)
  const outputPath = path.join(DETAIL_DIR, `${stem}-detail.png`)
  const markedPath = path.join(DEBUG_DIR, `${stem}-marked-parent.png`)
  const existing = summary.items[hotspot.id]

  await createMarkedParentImage(rootPath, hotspot, markedPath)
  const rootReference = await readOptionalBase64Png(rootPath)
  const prompt = buildDetailFramePrompt(rootNode, hotspot)
  const startedAt = Date.now()
  const referenceInputs = {
    rootImage: rootReference ? path.relative(ROOT, rootReference.path).replace(/\\/g, "/") : null,
    markedParentImage: path.relative(ROOT, markedPath).replace(/\\/g, "/"),
    strategy:
      "try image reference pair first, then marked-parent-only, then text-only fallback",
  }
  if (!force && existing?.status === "ready" && existsSync(outputPath)) {
    summary.items[hotspot.id] = {
      ...existing,
      markedParentImage: path.relative(ROOT, markedPath).replace(/\\/g, "/"),
      referenceInputs,
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.log(`${hotspot.id}: ready, refreshed debug reference`)
    continue
  }
  summary.items[hotspot.id] = {
    hotspotId: hotspot.id,
    label: hotspot.label,
    detailTitle: hotspot.detail?.nextPageTitle || hotspot.detail?.title || hotspot.label,
    prompt,
    promptHash: promptHash(prompt),
    imagePath: path.relative(ROOT, outputPath).replace(/\\/g, "/"),
    imageUrl: publicUrl(outputPath),
    provider: summary.provider,
    status: "generating",
    markedParentImage: path.relative(ROOT, markedPath).replace(/\\/g, "/"),
    referenceInputs,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  await writeJson(SUMMARY_PATH, summary)
  console.log(`${hotspot.id}: generating detail frame`)

  try {
    const result = await generateImage(prompt, [rootPath, markedPath])
    await writeFile(outputPath, result.buffer)
    summary.items[hotspot.id] = {
      ...summary.items[hotspot.id],
      provider: result.provider,
      inputMode: result.inputMode,
      status: "ready",
      bytes: result.buffer.byteLength,
      durationMs: Date.now() - startedAt,
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.log(`${hotspot.id}: ready ${result.buffer.byteLength}`)
  } catch (error) {
    summary.items[hotspot.id] = {
      ...summary.items[hotspot.id],
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.error(`${hotspot.id}: failed`, error)
  }
}
