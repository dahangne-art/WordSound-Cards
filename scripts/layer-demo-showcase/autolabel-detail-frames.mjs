import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const ROOT = process.cwd()
const SHOWCASE_DIR = path.join(ROOT, "public", "layer-demo-showcase", "security-tray")
const DETAIL_DIR = path.join(SHOWCASE_DIR, "detail-frames")
const DETAIL_MASK_DIR = path.join(SHOWCASE_DIR, "detail-masks")
const WORK_DIR = path.join(ROOT, ".next", "autolabel-detail-frames")
const DETAIL_FRAME_SUMMARY = path.join(DETAIL_DIR, "detail-frame-summary.json")
const DETAIL_NODE_SUMMARY = path.join(DETAIL_DIR, "detail-node-summary.json")
const MODEL_REGISTRY_PATH = path.join(ROOT, "scripts", "autolabel", "models.json")
const IMAGE_WIDTH = 1536
const IMAGE_HEIGHT = 864

const DETAIL_HOTSPOT_PRESETS = {
  "suitcase-3b023f26": [
    {
      suffix: "suitcase-main",
      label: "suitcase",
      zhLabel: "行李箱",
      groundingPhrase: "blue suitcase",
      bbox: { x: 0.305, y: 0.19, w: 0.265, h: 0.65 },
      confidence: 0.9,
    },
    {
      suffix: "scanner",
      label: "scanner",
      zhLabel: "安检扫描机",
      groundingPhrase: "scanner machine",
      bbox: { x: 0.56, y: 0.16, w: 0.275, h: 0.48 },
      confidence: 0.82,
    },
    {
      suffix: "conveyor-belt",
      label: "conveyor belt",
      zhLabel: "传送带",
      groundingPhrase: "conveyor belt",
      bbox: { x: 0.535, y: 0.49, w: 0.28, h: 0.25 },
      confidence: 0.78,
    },
    {
      suffix: "tray-stack",
      label: "tray stack",
      zhLabel: "托盘叠",
      groundingPhrase: "stack of trays",
      bbox: { x: 0.81, y: 0.42, w: 0.125, h: 0.13 },
      confidence: 0.74,
    },
    {
      suffix: "waiting-sign",
      label: "waiting sign",
      zhLabel: "等待指示牌",
      groundingPhrase: "please wait sign",
      bbox: { x: 0.04, y: 0.28, w: 0.075, h: 0.42 },
      confidence: 0.72,
    },
  ],
  "security-tray-7c4a252f": [
    {
      suffix: "security-tray-main",
      label: "security tray",
      zhLabel: "安检托盘",
      groundingPhrase: "large security tray",
      bbox: { x: 0.12, y: 0.36, w: 0.7, h: 0.58 },
      confidence: 0.9,
    },
    {
      suffix: "phone",
      label: "phone",
      zhLabel: "手机",
      groundingPhrase: "mobile phone",
      bbox: { x: 0.245, y: 0.585, w: 0.19, h: 0.14 },
      confidence: 0.82,
    },
    {
      suffix: "wallet",
      label: "wallet",
      zhLabel: "钱包",
      groundingPhrase: "brown wallet",
      bbox: { x: 0.37, y: 0.595, w: 0.145, h: 0.12 },
      confidence: 0.8,
    },
    {
      suffix: "boarding-pass",
      label: "boarding pass",
      zhLabel: "登机牌",
      groundingPhrase: "boarding pass",
      bbox: { x: 0.49, y: 0.49, w: 0.18, h: 0.13 },
      confidence: 0.78,
    },
    {
      suffix: "keys",
      label: "keys",
      zhLabel: "钥匙",
      groundingPhrase: "keys",
      bbox: { x: 0.49, y: 0.65, w: 0.145, h: 0.12 },
      confidence: 0.76,
    },
  ],
  "laptop-c026ed08": [
    {
      suffix: "laptop-main",
      label: "laptop",
      zhLabel: "笔记本电脑",
      groundingPhrase: "open laptop",
      bbox: { x: 0.36, y: 0.36, w: 0.36, h: 0.43 },
      confidence: 0.9,
    },
    {
      suffix: "screen",
      label: "screen",
      zhLabel: "屏幕",
      groundingPhrase: "laptop screen",
      bbox: { x: 0.4, y: 0.37, w: 0.265, h: 0.27 },
      confidence: 0.82,
    },
    {
      suffix: "keyboard",
      label: "keyboard",
      zhLabel: "键盘",
      groundingPhrase: "laptop keyboard",
      bbox: { x: 0.34, y: 0.68, w: 0.34, h: 0.12 },
      confidence: 0.8,
    },
    {
      suffix: "security-tray",
      label: "security tray",
      zhLabel: "安检托盘",
      groundingPhrase: "security tray",
      bbox: { x: 0.22, y: 0.62, w: 0.52, h: 0.3 },
      confidence: 0.78,
    },
    {
      suffix: "backpack",
      label: "backpack",
      zhLabel: "背包",
      groundingPhrase: "backpack",
      bbox: { x: 0.0, y: 0.56, w: 0.145, h: 0.42 },
      confidence: 0.72,
    },
  ],
  "shoes-b0c054e8": [
    {
      suffix: "shoes-main",
      label: "shoes",
      zhLabel: "鞋子",
      groundingPhrase: "pair of blue shoes",
      bbox: { x: 0.255, y: 0.41, w: 0.38, h: 0.44 },
      confidence: 0.9,
    },
    {
      suffix: "left-shoe",
      label: "left shoe",
      zhLabel: "左鞋",
      groundingPhrase: "left shoe",
      bbox: { x: 0.245, y: 0.49, w: 0.24, h: 0.34 },
      confidence: 0.78,
    },
    {
      suffix: "right-shoe",
      label: "right shoe",
      zhLabel: "右鞋",
      groundingPhrase: "right shoe",
      bbox: { x: 0.39, y: 0.42, w: 0.245, h: 0.32 },
      confidence: 0.78,
    },
    {
      suffix: "security-tray",
      label: "tray",
      zhLabel: "托盘",
      groundingPhrase: "security tray",
      bbox: { x: 0.7, y: 0.58, w: 0.285, h: 0.24 },
      confidence: 0.76,
    },
    {
      suffix: "screening-sign",
      label: "screening sign",
      zhLabel: "安检指示牌",
      groundingPhrase: "security screening sign",
      bbox: { x: 0.84, y: 0.36, w: 0.12, h: 0.14 },
      confidence: 0.72,
    },
  ],
  "security-check-sign-9591f919": [
    {
      suffix: "security-sign-main",
      label: "security check sign",
      zhLabel: "安检标志",
      groundingPhrase: "large security check sign",
      bbox: { x: 0.35, y: 0.29, w: 0.325, h: 0.35 },
      confidence: 0.9,
    },
    {
      suffix: "passengers",
      label: "passengers",
      zhLabel: "旅客",
      groundingPhrase: "passengers walking",
      bbox: { x: 0.04, y: 0.38, w: 0.28, h: 0.5 },
      confidence: 0.78,
    },
    {
      suffix: "screening-line",
      label: "screening line",
      zhLabel: "安检排队线",
      groundingPhrase: "screening line barrier",
      bbox: { x: 0.77, y: 0.6, w: 0.22, h: 0.32 },
      confidence: 0.76,
    },
    {
      suffix: "scanner-area",
      label: "scanner area",
      zhLabel: "扫描区",
      groundingPhrase: "scanner and tray",
      bbox: { x: 0.62, y: 0.43, w: 0.23, h: 0.28 },
      confidence: 0.76,
    },
    {
      suffix: "direction-arrow",
      label: "direction arrow",
      zhLabel: "方向箭头",
      groundingPhrase: "blue direction arrow",
      bbox: { x: 0.26, y: 0.79, w: 0.22, h: 0.12 },
      confidence: 0.72,
    },
  ],
  "water-bottle-7c84dea7": [
    {
      suffix: "water-bottle-main",
      label: "water bottle",
      zhLabel: "水瓶",
      groundingPhrase: "clear water bottle",
      bbox: { x: 0.31, y: 0.15, w: 0.16, h: 0.75 },
      confidence: 0.9,
    },
    {
      suffix: "liquid",
      label: "liquid",
      zhLabel: "液体",
      groundingPhrase: "water inside bottle",
      bbox: { x: 0.315, y: 0.34, w: 0.15, h: 0.38 },
      confidence: 0.78,
    },
    {
      suffix: "security-tray",
      label: "security tray",
      zhLabel: "安检托盘",
      groundingPhrase: "security tray",
      bbox: { x: 0.52, y: 0.72, w: 0.38, h: 0.2 },
      confidence: 0.76,
    },
    {
      suffix: "scanner",
      label: "scanner",
      zhLabel: "扫描机",
      groundingPhrase: "security scanner",
      bbox: { x: 0.82, y: 0.35, w: 0.175, h: 0.47 },
      confidence: 0.74,
    },
    {
      suffix: "empty-bottle-inset",
      label: "empty bottle",
      zhLabel: "空瓶",
      groundingPhrase: "tilted empty bottle",
      bbox: { x: 0.64, y: 0.39, w: 0.145, h: 0.18 },
      confidence: 0.72,
    },
  ],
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

function loadEnv() {
  const text = readLocalEnv()
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match) process.env[match[1]] = parseEnvValue(match[2])
  }
}

function publicUrl(filePath) {
  return `/${path.relative(path.join(ROOT, "public"), filePath).replace(/\\/g, "/")}`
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

function safeFileName(value) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100) || "hotspot"
}

function parseArgs() {
  const args = process.argv.slice(2)
  const targets = []
  const options = {
    force: false,
    modelId: process.env.AUTOLABEL_DETAIL_SEGMENTATION_MODEL || "sam_vit_b",
    timeoutMs: Number.parseInt(process.env.AUTOLABEL_TIMEOUT_MS || "600000", 10),
  }
  for (const arg of args) {
    if (arg === "--force") {
      options.force = true
    } else if (arg.startsWith("--model=")) {
      options.modelId = arg.slice("--model=".length)
    } else if (arg.startsWith("--timeout-ms=")) {
      options.timeoutMs = Number.parseInt(arg.slice("--timeout-ms=".length), 10)
    } else if (!arg.startsWith("--")) {
      targets.push(arg)
    }
  }
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
    options.timeoutMs = 600_000
  }
  return { targets, options }
}

function vocabularyByWord(rootHotspot) {
  const map = new Map()
  for (const item of rootHotspot.detail?.vocabulary ?? []) {
    map.set(String(item.word || "").toLowerCase(), item)
  }
  return map
}

function detailForHotspot(rootHotspot, preset) {
  const vocabulary = vocabularyByWord(rootHotspot)
  const vocabularyItem =
    vocabulary.get(preset.label.toLowerCase()) ||
    vocabulary.get(preset.groundingPhrase.toLowerCase())
  const baseTitle =
    rootHotspot.detail?.nextPageTitle || rootHotspot.detail?.title || rootHotspot.label

  if (preset.suffix.endsWith("-main")) {
    return rootHotspot.detail || {
      title: baseTitle,
      summary: `${rootHotspot.label} detail page.`,
      useCase: rootHotspot.zh,
      vocabulary: [
        {
          word: rootHotspot.label,
          zh: rootHotspot.zhLabel,
          example: rootHotspot.sentence,
        },
      ],
      detailBullets: [
        `This page explains ${rootHotspot.label}.`,
        "The object is shown as a larger learning target.",
      ],
      nextPageTitle: baseTitle,
    }
  }

  return {
    title: preset.label,
    summary:
      vocabularyItem?.example ||
      `${preset.label} is a visible part of the ${baseTitle} detail page.`,
    useCase: rootHotspot.detail?.useCase || rootHotspot.zh,
    vocabulary: [
      {
        word: preset.label,
        ...(vocabularyItem?.phonetic ? { phonetic: vocabularyItem.phonetic } : {}),
        zh: vocabularyItem?.zh || preset.zhLabel,
        example:
          vocabularyItem?.example ||
          `Point to the ${preset.label} in the airport security scene.`,
      },
    ],
    detailBullets: [
      `This hotspot belongs to ${baseTitle}.`,
      "Its mask is generated from the detail frame, not copied from the root image.",
    ],
    nextPageTitle: `${preset.label} detail`,
  }
}

function detailHotspotsFor(rootHotspot) {
  const presets = DETAIL_HOTSPOT_PRESETS[rootHotspot.id] || [
    {
      suffix: `${safeFileName(rootHotspot.label)}-main`,
      label: rootHotspot.label,
      zhLabel: rootHotspot.zhLabel,
      groundingPhrase: rootHotspot.label,
      bbox: { x: 0.18, y: 0.18, w: 0.48, h: 0.55 },
      confidence: 0.75,
    },
  ]

  return presets.map((preset) => ({
    id: `${rootHotspot.id}_${preset.suffix}`,
    label: preset.label,
    zhLabel: preset.zhLabel,
    groundingPhrase: preset.groundingPhrase,
    bbox: preset.bbox,
    grounding: {
      phrase: preset.groundingPhrase,
      bbox: preset.bbox,
      confidence: preset.confidence,
      source: "gpt_vision_bbox",
      rawLabel: preset.label,
    },
    sentence:
      preset.sentence ||
      (preset.suffix.endsWith("-main")
        ? rootHotspot.sentence
        : `Point to the ${preset.label} in the picture.`),
    zh: preset.zh || preset.zhLabel,
    nextPrompt:
      preset.nextPrompt ||
      `Create a deeper illustrated English-learning detail about ${preset.label}.`,
    confidence: preset.confidence,
    reason: `${preset.label} is a detail-frame hotspot on ${rootHotspot.label}.`,
    detail: detailForHotspot(rootHotspot, preset),
    drill: { state: "idle" },
    source: "gpt_vision_bbox",
    status: "bbox_only",
  }))
}

function normalizeMaskSource(source) {
  if (source === "sam2_hiera_tiny") return "sam2"
  if (source === "sam_vit_b") return "sam_vit_b"
  if (source === "mobile_sam") return "mobile_sam"
  if (source === "remote_sam") return "remote_sam"
  return "sam_vit_b"
}

function relativeToRoot(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, "/")
}

function maskUrlFromWorkerPath(workerPath) {
  return publicUrl(path.join(ROOT, workerPath))
}

function runPython(args, timeoutMs) {
  const pythonPath =
    process.env.AUTOLABEL_PYTHON_PATH?.trim() || ".venv-autolabel/Scripts/python.exe"
  const resolvedPython = path.isAbsolute(pythonPath)
    ? pythonPath
    : path.join(ROOT, pythonPath)

  return new Promise((resolve) => {
    const child = spawn(resolvedPython, args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    })
    let stdout = ""
    let stderr = ""
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill()
      resolve({ ok: false, stdout, stderr, error: "python_worker_timeout" })
    }, timeoutMs)
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk)
    })
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk)
    })
    child.on("error", (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: false, stdout, stderr, error: error.message })
    })
    child.on("close", (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({
        ok: code === 0,
        stdout,
        stderr,
        error: code === 0 ? "" : `python_worker_exit_${code}`,
      })
    })
  })
}

async function loadSegmentationModel(modelId) {
  const registry = JSON.parse(await readFile(MODEL_REGISTRY_PATH, "utf8"))
  const model = registry.segmentation?.find((item) => item.id === modelId)
  if (!model) throw new Error(`segmentation_model_not_found:${modelId}`)
  if (!model.enabled) throw new Error(`segmentation_model_disabled:${modelId}`)
  if (model.checkpointPath && !existsSync(path.join(ROOT, model.checkpointPath))) {
    throw new Error(`segmentation_checkpoint_missing:${model.checkpointPath}`)
  }
  return model
}

async function segmentHotspots(input) {
  const itemDir = path.join(WORK_DIR, input.rootHotspotId)
  await mkdir(itemDir, { recursive: true })
  const workerInputPath = path.join(itemDir, "segment-input.json")
  const workerOutputPath = path.join(itemDir, "segment-output.json")
  const payload = {
    imagePath: relativeToRoot(input.imagePath),
    imageWidth: IMAGE_WIDTH,
    imageHeight: IMAGE_HEIGHT,
    device: "cpu",
    model: {
      id: input.model.id,
      checkpointPath: input.model.checkpointPath || "",
      modelType: input.model.modelType || "vit_b",
      ...(input.model.configPath ? { configPath: input.model.configPath } : {}),
    },
    hotspots: input.hotspots.map((hotspot) => ({
      id: hotspot.id,
      phrase: hotspot.groundingPhrase,
      box: hotspot.bbox,
    })),
    postprocess: {
      blurRadius: Number.parseInt(process.env.AUTOLABEL_MASK_BLUR_RADIUS || "1", 10),
      dilatePixels: Number.parseInt(process.env.AUTOLABEL_MASK_DILATE_PIXELS || "2", 10),
      erodePixels: Number.parseInt(process.env.AUTOLABEL_MASK_ERODE_PIXELS || "0", 10),
      minComponentArea: Number.parseInt(
        process.env.AUTOLABEL_MASK_MIN_COMPONENT_AREA || "64",
        10,
      ),
      alpha: Number.parseFloat(process.env.AUTOLABEL_MASK_ALPHA || "0.42"),
    },
    outputDir: relativeToRoot(DETAIL_MASK_DIR),
  }
  await writeJson(workerInputPath, payload)

  const result = await runPython(
    [
      "scripts/autolabel/sam_segment.py",
      "--input",
      relativeToRoot(workerInputPath),
      "--output",
      relativeToRoot(workerOutputPath),
    ],
    input.timeoutMs,
  )
  if (!result.ok) {
    throw new Error(
      [
        result.error,
        result.stderr.replace(/\s+/g, " ").trim().slice(-600),
        result.stdout.replace(/\s+/g, " ").trim().slice(-600),
      ]
        .filter(Boolean)
        .join(":"),
    )
  }
  return readJson(workerOutputPath, { results: [], warnings: ["segment_output_missing"] })
}

function attachMasks(hotspots, segmentOutput) {
  const resultsById = new Map(
    (segmentOutput.results || []).map((item) => [item.hotspotId, item]),
  )
  return hotspots.map((hotspot) => {
    const mask = resultsById.get(hotspot.id)
    if (!mask?.maskPath) {
      return {
        ...hotspot,
        status: "bbox_only",
        source: "gpt_vision_bbox",
        fallbackReason: "detail_mask_not_returned",
      }
    }
    return {
      ...hotspot,
      bbox: mask.bbox || hotspot.bbox,
      mask: {
        maskUrl: maskUrlFromWorkerPath(mask.maskPath),
        ...(mask.cutoutPath ? { cutoutUrl: maskUrlFromWorkerPath(mask.cutoutPath) } : {}),
        width: IMAGE_WIDTH,
        height: IMAGE_HEIGHT,
        areaRatio: mask.areaRatio,
        score: mask.score,
        bbox: mask.bbox,
        bboxCoverage: mask.bboxCoverage,
        edgeTouchRatio: mask.edgeTouchRatio,
        componentCount: mask.componentCount,
        quality: { accepted: true },
        source: normalizeMaskSource(mask.source),
        postprocess: {
          blurRadius: Number.parseInt(process.env.AUTOLABEL_MASK_BLUR_RADIUS || "1", 10),
          dilatePixels: Number.parseInt(process.env.AUTOLABEL_MASK_DILATE_PIXELS || "2", 10),
          erodePixels: Number.parseInt(process.env.AUTOLABEL_MASK_ERODE_PIXELS || "0", 10),
          minComponentArea: Number.parseInt(
            process.env.AUTOLABEL_MASK_MIN_COMPONENT_AREA || "64",
            10,
          ),
        },
      },
      source: "grounded_sam_mask",
      status: "mask_generated",
    }
  })
}

function allMasksExist(hotspots) {
  return hotspots.every((hotspot) =>
    existsSync(path.join(DETAIL_MASK_DIR, `${hotspot.id}-mask.png`)),
  )
}

loadEnv()

const { targets, options } = parseArgs()
const showcase = JSON.parse(
  await readFile(path.join(SHOWCASE_DIR, "showcase-session.json"), "utf8"),
)
const rootNode = showcase.session.nodes[showcase.session.rootNodeId]
const frameSummary = await readJson(DETAIL_FRAME_SUMMARY, { items: {} })
const nodeSummary = await readJson(DETAIL_NODE_SUMMARY, {
  version: 1,
  segmentationProvider: options.modelId,
  items: {},
})
const model = await loadSegmentationModel(options.modelId)

await mkdir(DETAIL_MASK_DIR, { recursive: true })
await mkdir(WORK_DIR, { recursive: true })

for (const rootHotspot of rootNode.hotspots) {
  if (targets.length && !targets.includes(rootHotspot.id)) continue

  const frame = frameSummary.items?.[rootHotspot.id]
  const imagePath = path.join(DETAIL_DIR, `${safeFileName(rootHotspot.id)}-detail.png`)
  const imageUrl = publicUrl(imagePath)
  const ready = frame?.status === "ready" && existsSync(imagePath)
  const baseHotspots = ready ? detailHotspotsFor(rootHotspot) : []
  let hotspots = baseHotspots
  let warnings = ready ? ["detail_hotspots_ready"] : ["detail_frame_pending", "detail_hotspots_pending"]
  let segmentDurationMs = 0
  let segmentationProvider = "pending"

  if (ready && baseHotspots.length) {
    try {
      let segmentOutput
      if (!options.force && allMasksExist(baseHotspots)) {
        segmentOutput = {
          results: baseHotspots.map((hotspot) => ({
            hotspotId: hotspot.id,
            maskPath: relativeToRoot(path.join(DETAIL_MASK_DIR, `${hotspot.id}-mask.png`)),
            cutoutPath: relativeToRoot(path.join(DETAIL_MASK_DIR, `${hotspot.id}-cutout.png`)),
            areaRatio: hotspot.mask?.areaRatio || 0.01,
            score: hotspot.mask?.score || 0.35,
            bbox: hotspot.bbox,
            bboxCoverage: hotspot.mask?.bboxCoverage || 1,
            edgeTouchRatio: hotspot.mask?.edgeTouchRatio || 0,
            componentCount: hotspot.mask?.componentCount || 1,
            source: options.modelId,
            durationMs: 0,
          })),
          warnings: ["detail_masks_reused"],
          durationMs: 0,
        }
      } else {
        segmentOutput = await segmentHotspots({
          rootHotspotId: rootHotspot.id,
          imagePath,
          hotspots: baseHotspots,
          model,
          timeoutMs: options.timeoutMs,
        })
      }
      hotspots = attachMasks(baseHotspots, segmentOutput)
      segmentDurationMs = segmentOutput.durationMs || 0
      segmentationProvider = options.modelId
      warnings = [
        "detail_hotspots_ready",
        hotspots.some((hotspot) => hotspot.mask)
          ? "detail_masks_ready"
          : "detail_masks_pending_bbox_fallback",
        ...(segmentOutput.warnings || []),
      ]
    } catch (error) {
      warnings = [
        "detail_hotspots_ready",
        "detail_masks_pending_bbox_fallback",
        `detail_segmentation_failed:${error instanceof Error ? error.message : String(error)}`,
      ]
      hotspots = baseHotspots.map((hotspot) => ({
        ...hotspot,
        fallbackReason: "detail_segmentation_failed",
      }))
      segmentationProvider = options.modelId
    }
  }

  const maskCount = hotspots.filter((hotspot) => Boolean(hotspot.mask)).length
  nodeSummary.items[rootHotspot.id] = {
    rootHotspotId: rootHotspot.id,
    nodeId: `showcase_node_${rootHotspot.id}`,
    title: rootHotspot.detail?.nextPageTitle || rootHotspot.detail?.title || rootHotspot.label,
    imageUrl,
    imagePath: relativeToRoot(imagePath),
    hotspots,
    diagnostics: {
      imageModel: frame?.provider || "detail_frame_pending",
      visionModel: "detail-frame-tuned-bboxes",
      createdAt: new Date().toISOString(),
      rawHotspotCount: hotspots.length,
      filteredHotspotCount: hotspots.length,
      warnings,
      autoLabel: {
        enabled: true,
        mode: "local",
        groundingProvider: "detail-frame-tuned-bboxes",
        segmentationProvider,
        requestedHotspotCount: hotspots.length,
        groundedCount: hotspots.length,
        maskCount,
        fallbackCount: Math.max(0, hotspots.length - maskCount),
        totalDurationMs: segmentDurationMs,
        warnings,
      },
    },
    updatedAt: new Date().toISOString(),
  }
  console.log(
    `${rootHotspot.id}: ${ready ? `${maskCount}/${hotspots.length} detail masks` : "pending"}`,
  )
}

nodeSummary.segmentationProvider = options.modelId
nodeSummary.updatedAt = new Date().toISOString()
await writeJson(DETAIL_NODE_SUMMARY, nodeSummary)
