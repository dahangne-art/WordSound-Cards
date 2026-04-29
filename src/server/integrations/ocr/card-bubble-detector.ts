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
import type { PixelBox } from "@/types/generator"

export type DetectedBubbleItem = {
  ocrId: string
  box: PixelBox
  fillRate?: number
}

export type DetectedBubbleResult = {
  imageWidth: number
  imageHeight: number
  bubbleCount: number
  matchedCount: number
  items: DetectedBubbleItem[]
}

function getDefaultPythonPath() {
  return process.platform === "win32"
    ? path.join(process.cwd(), ".venv-rapidocr", "Scripts", "python.exe")
    : path.join(process.cwd(), ".venv-rapidocr", "bin", "python")
}

function resolveProjectPath(input: string) {
  return path.isAbsolute(input) ? input : path.join(process.cwd(), input)
}

function getPythonPath() {
  return (
    env.OCR_PYTHON_PATH?.trim() ||
    env.PADDLEOCR_PYTHON_PATH?.trim() ||
    getDefaultPythonPath()
  )
}

function getScriptPath() {
  return resolveProjectPath(
    process.env.CARD_BUBBLE_SCRIPT_PATH?.trim() ||
      "scripts/detect-card-bubbles.py",
  )
}

function getTimeoutMs() {
  const parsed = Number.parseInt(
    process.env.CARD_BUBBLE_TIMEOUT_MS ?? "",
    10,
  )
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30_000
}

export function isCardBubbleDetectionEnabled() {
  return process.env.CARD_BUBBLE_DETECTION_ENABLED?.trim().toLowerCase() !== "false"
}

function summarizeOutput(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim()
  return normalized.length > 1000
    ? `${normalized.slice(0, 1000)}...`
    : normalized
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function parseResult(value: unknown): DetectedBubbleResult {
  if (!value || typeof value !== "object") {
    throw new Error("白框检测输出不是 JSON object")
  }
  const record = value as Record<string, unknown>
  const items = Array.isArray(record.items) ? record.items : []

  return {
    imageWidth: isFiniteNumber(record.imageWidth) ? record.imageWidth : 0,
    imageHeight: isFiniteNumber(record.imageHeight) ? record.imageHeight : 0,
    bubbleCount: isFiniteNumber(record.bubbleCount) ? record.bubbleCount : 0,
    matchedCount: isFiniteNumber(record.matchedCount) ? record.matchedCount : 0,
    items: items
      .map((item): DetectedBubbleItem | null => {
        if (!item || typeof item !== "object") return null
        const itemRecord = item as Record<string, unknown>
        const box = itemRecord.box
        if (!box || typeof box !== "object") return null
        const boxRecord = box as Record<string, unknown>
        if (
          typeof itemRecord.ocrId !== "string" ||
          !isFiniteNumber(boxRecord.x) ||
          !isFiniteNumber(boxRecord.y) ||
          !isFiniteNumber(boxRecord.w) ||
          !isFiniteNumber(boxRecord.h)
        ) {
          return null
        }
        return {
          ocrId: itemRecord.ocrId,
          box: {
            x: boxRecord.x,
            y: boxRecord.y,
            w: boxRecord.w,
            h: boxRecord.h,
          },
          fillRate: isFiniteNumber(itemRecord.fillRate)
            ? itemRecord.fillRate
            : undefined,
        }
      })
      .filter((item): item is DetectedBubbleItem => Boolean(item)),
  }
}

async function runProcess(input: {
  imagePath: string
  ocrItemsPath: string
  outputPath: string
}) {
  const child = spawn(
    getPythonPath(),
    [
      getScriptPath(),
      input.imagePath,
      "--ocr-items",
      input.ocrItemsPath,
      "--output",
      input.outputPath,
    ],
    {
      cwd: process.cwd(),
      windowsHide: true,
    },
  )

  let stdout = ""
  let stderr = ""
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    child.kill()
  }, getTimeoutMs())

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
        reject(new Error(`白框检测超时 (${getTimeoutMs()}ms)`))
        return
      }
      if (code !== 0) {
        reject(
          new Error(
            `白框检测退出码 ${code}; stdout=${summarizeOutput(
              stdout,
            )}; stderr=${summarizeOutput(stderr)}`,
          ),
        )
        return
      }
      resolve()
    })
  })
}

export async function detectCardBubbleBoxes(input: {
  imageUrl: string
  generationNo: string
  ocrItems: Array<{
    id: string
    text: string
    score: number
    box: PixelBox
  }>
}): Promise<DetectedBubbleResult> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "dancikapian-bubbles-"))

  try {
    const asset = await resolveImageAsset(input.imageUrl)
    const extension = getFileExtension(asset.mediaType)
    const imagePath = path.join(tempDir, `${input.generationNo}.${extension}`)
    const ocrItemsPath = path.join(tempDir, `${input.generationNo}.ocr-items.json`)
    const outputPath = path.join(tempDir, `${input.generationNo}.bubbles.json`)

    await writeFile(imagePath, asset.buffer)
    await writeFile(
      ocrItemsPath,
      JSON.stringify({ items: input.ocrItems }, null, 2),
      "utf8",
    )
    await runProcess({ imagePath, ocrItemsPath, outputPath })

    return parseResult(JSON.parse(await readFile(outputPath, "utf8")) as unknown)
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
