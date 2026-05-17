import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { pipeline } from "node:stream/promises"

const root = process.cwd()

const models = [
  {
    id: "sam_vit_b",
    url: "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth",
    path: "models/sam/sam_vit_b_01ec64.pth",
    minBytes: 300 * 1024 * 1024,
    required: true,
  },
  {
    id: "mobile_sam",
    url: "https://raw.githubusercontent.com/ChaoningZhang/MobileSAM/master/weights/mobile_sam.pt",
    path: "models/mobile-sam/mobile_sam.pt",
    minBytes: 30 * 1024 * 1024,
    required: false,
  },
  {
    id: "sam2_hiera_tiny",
    url: "https://dl.fbaipublicfiles.com/segment_anything_2/092824/sam2.1_hiera_tiny.pt",
    path: "models/sam2/sam2.1_hiera_tiny.pt",
    minBytes: 120 * 1024 * 1024,
    required: false,
  },
  {
    id: "sam2_hiera_tiny_config",
    url: [
      "https://raw.githubusercontent.com/facebookresearch/sam2/main/sam2/configs/sam2.1/sam2.1_hiera_t.yaml",
      "https://github.com/facebookresearch/sam2/raw/main/sam2/configs/sam2.1/sam2.1_hiera_t.yaml",
    ],
    path: "models/sam2/sam2.1_hiera_t.yaml",
    minBytes: 100,
    required: false,
  },
  {
    id: "grounding_dino_swin_t",
    url: "https://github.com/IDEA-Research/GroundingDINO/releases/download/v0.1.0-alpha/groundingdino_swint_ogc.pth",
    path: "models/grounding-dino/groundingdino_swint_ogc.pth",
    minBytes: 600 * 1024 * 1024,
    required: false,
  },
  {
    id: "grounding_dino_swin_t_config",
    url: "https://raw.githubusercontent.com/IDEA-Research/GroundingDINO/main/groundingdino/config/GroundingDINO_SwinT_OGC.py",
    path: "models/grounding-dino/GroundingDINO_SwinT_OGC.py",
    minBytes: 100,
    required: false,
  },
]

async function download(model) {
  const target = join(root, model.path)
  if (existsSync(target) && statSync(target).size >= model.minBytes) {
    console.log(`[autolabel] ${model.id} exists: ${model.path}`)
    return true
  }

  mkdirSync(dirname(target), { recursive: true })
  console.log(`[autolabel] downloading ${model.id}`)
  let response
  const urls = Array.isArray(model.url) ? model.url : [model.url]
  for (const url of urls) {
    try {
      response = await fetch(url)
    } catch (error) {
      console.warn(
        `[autolabel] ${model.id} download failed from ${url}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
      continue
    }
    if (response.ok && response.body) break
    console.warn(`[autolabel] ${model.id} download failed from ${url}: HTTP ${response.status}`)
  }
  if (!response || !response.ok || !response.body) {
    const message = `${model.id} download failed`
    if (model.required) throw new Error(message)
    console.warn(`[autolabel] ${message}`)
    return false
  }

  await pipeline(response.body, createWriteStream(target))
  const size = statSync(target).size
  if (size < model.minBytes) {
    const message = `${model.id} file too small: ${size}`
    if (model.required) throw new Error(message)
    console.warn(`[autolabel] ${message}`)
    return false
  }

  console.log(`[autolabel] downloaded ${model.id}: ${model.path}`)
  return true
}

for (const model of models) {
  await download(model)
}
