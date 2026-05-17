import { createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const ROOT = process.cwd()
const SHOWCASE_DIR = path.join(ROOT, "public", "layer-demo-showcase", "security-tray")
const MOTION_DIR = path.join(SHOWCASE_DIR, "motion")
const DETAIL_DIR = path.join(SHOWCASE_DIR, "detail-frames")
const TRANSITION_DIR = path.join(SHOWCASE_DIR, "transitions")
const SUMMARY_PATH = path.join(TRANSITION_DIR, "kling-detail-transition-summary.json")

function loadEnv() {
  const text = readLocalEnv()
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match) process.env[match[1]] = parseEnvValue(match[2])
  }
}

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

function requireEnv(name) {
  const value = process.env[name]
  if (!value) throw new Error(`missing_env:${name}`)
  return value
}

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
}

function createJwt() {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: "HS256", typ: "JWT" }
  const payload = {
    iss: requireEnv("KLING_ACCESS_KEY"),
    exp: now + 1800,
    nbf: now - 5,
  }
  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(
    JSON.stringify(payload),
  )}`
  const signature = createHmac("sha256", requireEnv("KLING_SECRET_KEY"))
    .update(unsigned)
    .digest()
  return `${unsigned}.${base64Url(signature)}`
}

function headers() {
  return {
    Authorization: `Bearer ${createJwt()}`,
    "Content-Type": "application/json",
  }
}

async function imageBase64(filePath) {
  return (await readFile(filePath)).toString("base64")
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

function endpoint(taskId = "") {
  const base = (process.env.KLING_BASE_URL || "https://api-beijing.klingai.com").replace(
    /\/+$/,
    "",
  )
  return `${base}/v1/videos/omni-video${taskId ? `/${encodeURIComponent(taskId)}` : ""}`
}

function publicUrl(filePath) {
  return `/${path.relative(path.join(ROOT, "public"), filePath).replace(/\\/g, "/")}`
}

async function submitTask(hotspot, rootImage, detailImage) {
  const prompt = [
    `Animate a clean interactive English-learning flipbook transition.`,
    `Use <<<image_1>>> as the exact first frame: the full airport security illustration.`,
    `Use <<<image_2>>> as the exact final frame: the finished illustrated detail page focused on ${hotspot.label}.`,
    `Move smoothly from the full scene into the selected subject and resolve exactly into the provided detail page.`,
    `Keep the educational illustration style consistent.`,
    `Do not add extra text overlays beyond the text already in the provided frames.`,
    `Do not change the final frame text.`,
    `Do not suddenly move toward another object.`,
    `No unrelated objects. Stable composition. Soft camera motion.`,
  ].join("\n")
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model_name: process.env.KLING_OMNI_VIDEO_MODEL || "kling-video-o1",
      prompt,
      image_list: [
        {
          image_url: rootImage,
          type: "first_frame",
        },
        {
          image_url: detailImage,
          type: "end_frame",
        },
      ],
      duration: process.env.KLING_VIDEO_DURATION || "5",
      mode: process.env.KLING_VIDEO_MODE || "pro",
      aspect_ratio: "16:9",
      callback_url: "",
      external_task_id: `openflipbook_${hotspot.id}_${Date.now()}`,
    }),
    signal: AbortSignal.timeout(120_000),
  })
  const data = await response.json().catch(async () => ({ raw: await response.text() }))
  if (!response.ok || data.code !== 0) {
    throw new Error(`submit_failed:${response.status}:${JSON.stringify(data).slice(0, 300)}`)
  }
  return data.data.task_id
}

async function getTask(taskId) {
  const response = await fetch(endpoint(taskId), {
    headers: headers(),
    signal: AbortSignal.timeout(60_000),
  })
  const data = await response.json().catch(async () => ({ raw: await response.text() }))
  if (!response.ok || data.code !== 0) {
    throw new Error(`task_failed:${response.status}:${JSON.stringify(data).slice(0, 300)}`)
  }
  return data.data
}

async function waitTask(taskId) {
  const startedAt = Date.now()
  const timeoutMs = Number.parseInt(process.env.KLING_VIDEO_TIMEOUT_MS || "900000", 10)
  while (Date.now() - startedAt < timeoutMs) {
    const task = await getTask(taskId)
    if (task.task_status === "succeed") return task
    if (task.task_status === "failed") {
      throw new Error(`remote_failed:${task.task_status_msg || ""}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 8000))
  }
  throw new Error("timeout")
}

async function downloadVideo(videoUrl, filePath) {
  const response = await fetch(videoUrl, { signal: AbortSignal.timeout(240_000) })
  if (!response.ok) throw new Error(`download_failed:${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, buffer)
  return buffer.byteLength
}

loadEnv()
await mkdir(TRANSITION_DIR, { recursive: true })

const session = JSON.parse(
  await readFile(path.join(SHOWCASE_DIR, "showcase-session.json"), "utf8"),
)
const root = session.session.nodes[session.session.rootNodeId]
const detailSummary = await readJson(path.join(DETAIL_DIR, "detail-frame-summary.json"), {
  items: {},
})
const summary = await readJson(SUMMARY_PATH, {
  endpoint: "omni-video",
  model: process.env.KLING_OMNI_VIDEO_MODEL || "kling-video-o1",
  startImageUrl: "/layer-demo-showcase/security-tray/motion/root.png",
  items: {},
})

const rawArgs = process.argv.slice(2)
const force = rawArgs.includes("--force")
const targetIds = rawArgs.filter((arg) => !arg.startsWith("--"))
const hotspots = root.hotspots.filter(
  (hotspot) => !targetIds.length || targetIds.includes(hotspot.id),
)
const rootImage = await imageBase64(path.join(MOTION_DIR, "root.png"))

for (const hotspot of hotspots) {
  const current = summary.items[hotspot.id]
  if (!force && current?.status === "ready") {
    console.log(`${hotspot.id}: ready, skipped`)
    continue
  }
  const outputPath = path.join(TRANSITION_DIR, `${hotspot.id}-transition.mp4`)
  const detailPath = path.join(DETAIL_DIR, `${hotspot.id}-detail.png`)
  const detailItem = detailSummary.items?.[hotspot.id]
  if (detailItem?.status !== "ready") {
    summary.items[hotspot.id] = {
      ...(summary.items[hotspot.id] || {}),
      status: "failed",
      error: "detail_frame_not_ready",
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.error(`${hotspot.id}: failed detail_frame_not_ready`)
    continue
  }
  const detailImage = await imageBase64(detailPath)
  summary.items[hotspot.id] = {
    ...(summary.items[hotspot.id] || {}),
    hotspotId: hotspot.id,
    label: hotspot.label,
    provider: "kling",
    startImageUrl: publicUrl(path.join(MOTION_DIR, "root.png")),
    endImageUrl: publicUrl(detailPath),
    videoUrl: publicUrl(outputPath),
    status: "submitting",
    updatedAt: new Date().toISOString(),
  }
  await writeJson(SUMMARY_PATH, summary)
  console.log(`${hotspot.id}: submitting`)
  try {
    const taskId = !force && current?.taskId ? current.taskId : await submitTask(hotspot, rootImage, detailImage)
    summary.items[hotspot.id] = {
      ...summary.items[hotspot.id],
      taskId,
      status: "processing",
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.log(`${hotspot.id}: processing ${taskId}`)
    const task = await waitTask(taskId)
    const videoUrl = task.task_result?.videos?.[0]?.url
    if (!videoUrl) throw new Error("video_url_missing")
    const bytes = await downloadVideo(videoUrl, outputPath)
    summary.items[hotspot.id] = {
      ...summary.items[hotspot.id],
      taskId,
      status: "ready",
      output: path.relative(ROOT, outputPath).replace(/\\/g, "/"),
      videoUrl: publicUrl(outputPath),
      duration: task.task_result?.videos?.[0]?.duration,
      bytes,
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.log(`${hotspot.id}: ready ${bytes}`)
  } catch (error) {
    summary.items[hotspot.id] = {
      ...(summary.items[hotspot.id] || {}),
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      updatedAt: new Date().toISOString(),
    }
    await writeJson(SUMMARY_PATH, summary)
    console.error(`${hotspot.id}: failed`, error)
  }
}
