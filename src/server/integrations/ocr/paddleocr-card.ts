import "server-only"

import { spawn } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import { env } from "@/src/server/env"
import {
  getFileExtension,
  resolveImageAsset,
} from "@/src/server/integrations/storage/image-asset"

export type PaddleOcrBox = {
  x: number
  y: number
  w: number
  h: number
  x1?: number
  y1?: number
  x2?: number
  y2?: number
}

export type PaddleOcrItem = {
  id: string
  text: string
  score: number
  box: PaddleOcrBox
  poly?: number[][]
  words?: unknown
  wordBoxes?: unknown
}

export type PaddleOcrResult = {
  inputPath: string
  imageWidth: number
  imageHeight: number
  ocrVersion: string
  lang: string
  items: PaddleOcrItem[]
}

export function isPaddleOcrEnabled() {
  return (
    env.OCR_ENABLED?.trim().toLowerCase() ??
    env.PADDLEOCR_ENABLED.trim().toLowerCase()
  ) === "true"
}

export function getPaddleOcrMinScore() {
  const value = Number.parseFloat(
    env.OCR_MIN_SCORE?.trim() || env.PADDLEOCR_MIN_SCORE,
  )
  return Number.isFinite(value) && value >= 0 ? value : 0.5
}

export function getPaddleOcrTimeoutMs() {
  const value = Number.parseInt(
    env.OCR_TIMEOUT_MS?.trim() || env.PADDLEOCR_TIMEOUT_MS,
    10,
  )
  return Number.isFinite(value) && value > 0 ? value : 30_000
}

function getDefaultPythonPath() {
  return process.platform === "win32"
    ? path.join(process.cwd(), ".venv-rapidocr", "Scripts", "python.exe")
    : path.join(process.cwd(), ".venv-rapidocr", "bin", "python")
}

function resolveProjectPath(input: string) {
  return path.isAbsolute(input) ? input : path.join(process.cwd(), input)
}

function getPaddleOcrPythonPath() {
  return (
    env.OCR_PYTHON_PATH?.trim() ||
    env.PADDLEOCR_PYTHON_PATH?.trim() ||
    getDefaultPythonPath()
  )
}

function getPaddleOcrScriptPath() {
  return resolveProjectPath(
    env.OCR_SCRIPT_PATH?.trim() || env.PADDLEOCR_SCRIPT_PATH,
  )
}

function summarizeProcessOutput(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= 1200) return normalized
  return `${normalized.slice(0, 1200)}...`
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function parsePaddleOcrResult(value: unknown): PaddleOcrResult {
  if (!value || typeof value !== "object") {
    throw new Error("OCR 输出不是 JSON object")
  }

  const data = value as Record<string, unknown>
  const imageWidth = data.imageWidth
  const imageHeight = data.imageHeight
  const items = data.items

  if (!isFiniteNumber(imageWidth) || !isFiniteNumber(imageHeight)) {
    throw new Error("OCR 输出缺少 imageWidth/imageHeight")
  }
  if (!Array.isArray(items)) {
    throw new Error("OCR 输出缺少 items 数组")
  }

  const parsedItems = items
    .map((item): PaddleOcrItem | null => {
      if (!item || typeof item !== "object") return null
      const record = item as Record<string, unknown>
      const box = record.box
      if (!box || typeof box !== "object") return null
      const boxRecord = box as Record<string, unknown>

      if (
        typeof record.id !== "string" ||
        typeof record.text !== "string" ||
        !isFiniteNumber(record.score) ||
        !isFiniteNumber(boxRecord.x) ||
        !isFiniteNumber(boxRecord.y) ||
        !isFiniteNumber(boxRecord.w) ||
        !isFiniteNumber(boxRecord.h)
      ) {
        return null
      }

      return {
        id: record.id,
        text: record.text,
        score: record.score,
        box: {
          x: boxRecord.x,
          y: boxRecord.y,
          w: boxRecord.w,
          h: boxRecord.h,
          x1: isFiniteNumber(boxRecord.x1) ? boxRecord.x1 : undefined,
          y1: isFiniteNumber(boxRecord.y1) ? boxRecord.y1 : undefined,
          x2: isFiniteNumber(boxRecord.x2) ? boxRecord.x2 : undefined,
          y2: isFiniteNumber(boxRecord.y2) ? boxRecord.y2 : undefined,
        },
        poly: Array.isArray(record.poly) ? (record.poly as number[][]) : undefined,
        words: record.words,
        wordBoxes: record.wordBoxes,
      }
    })
    .filter((item): item is PaddleOcrItem => Boolean(item))

  return {
    inputPath: typeof data.inputPath === "string" ? data.inputPath : "",
    imageWidth,
    imageHeight,
    ocrVersion:
      typeof data.ocrVersion === "string" ? data.ocrVersion : "unknown",
    lang: typeof data.lang === "string" ? data.lang : "en",
    items: parsedItems,
  }
}

async function runProcess(input: {
  pythonPath: string
  scriptPath: string
  imagePath: string
  outputPath: string
  minScore: number
  timeoutMs: number
}) {
  const args = [
    input.scriptPath,
    input.imagePath,
    "--output",
    input.outputPath,
    "--min-score",
    String(input.minScore),
  ]

  const child = spawn(input.pythonPath, args, {
    cwd: process.cwd(),
    windowsHide: true,
  })

  let stdout = ""
  let stderr = ""
  let timedOut = false

  const timer = setTimeout(() => {
    timedOut = true
    child.kill()
  }, input.timeoutMs)

  child.stdout.setEncoding("utf8")
  child.stderr.setEncoding("utf8")
  child.stdout.on("data", (chunk) => {
    stdout += chunk
  })
  child.stderr.on("data", (chunk) => {
    stderr += chunk
  })

  await new Promise<void>((resolve, reject) => {
    child.on("error", reject)
    child.on("close", (code) => {
      clearTimeout(timer)
      if (timedOut) {
        reject(new Error(`OCR 超时 (${input.timeoutMs}ms)`))
        return
      }
      if (code !== 0) {
        reject(
          new Error(
            `OCR 退出码 ${code}; stdout=${summarizeProcessOutput(
              stdout,
            )}; stderr=${summarizeProcessOutput(stderr)}`,
          ),
        )
        return
      }
      resolve()
    })
  })
}

export async function runPaddleOcrForCard(input: {
  imageUrl: string
  generationNo: string
  minScore?: number
  timeoutMs?: number
}): Promise<PaddleOcrResult> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "dancikapian-ocr-"))

  try {
    const asset = await resolveImageAsset(input.imageUrl)
    const extension = getFileExtension(asset.mediaType)
    const imagePath = path.join(tempDir, `${input.generationNo}.${extension}`)
    const outputPath = path.join(tempDir, `${input.generationNo}.ocr.json`)

    await writeFile(imagePath, asset.buffer)
    await runProcess({
      pythonPath: getPaddleOcrPythonPath(),
      scriptPath: getPaddleOcrScriptPath(),
      imagePath,
      outputPath,
      minScore: input.minScore ?? getPaddleOcrMinScore(),
      timeoutMs: input.timeoutMs ?? getPaddleOcrTimeoutMs(),
    })

    const rawJson = await readFile(outputPath, "utf8")
    const parsed = JSON.parse(rawJson) as unknown
    return parsePaddleOcrResult(parsed)
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
