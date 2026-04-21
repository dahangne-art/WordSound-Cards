import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { env } from "@/src/server/env"

function ensureBufferFromDataUrl(input: string) {
  const match = input.match(/^data:(.+?);base64,(.+)$/)
  if (!match) return null

  return {
    mediaType: match[1] ?? "image/png",
    buffer: Buffer.from(match[2] ?? "", "base64"),
  }
}

function getFileExtension(mediaType: string) {
  if (mediaType.includes("png")) return "png"
  if (mediaType.includes("jpeg") || mediaType.includes("jpg")) return "jpg"
  if (mediaType.includes("webp")) return "webp"
  return "bin"
}

export async function persistGeneratedImage(
  imageUrl: string,
  fileName: string,
) {
  const parsed = ensureBufferFromDataUrl(imageUrl)
  if (!parsed) {
    return imageUrl
  }

  const now = new Date()
  const relativeDir = path.join(
    "uploads",
    "generated",
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, "0"),
  )
  const absDir = path.join(process.cwd(), "public", relativeDir)
  await mkdir(absDir, { recursive: true })

  const ext = getFileExtension(parsed.mediaType)
  const fullName = `${fileName}.${ext}`
  const absPath = path.join(absDir, fullName)
  await writeFile(absPath, parsed.buffer)

  const relativeUrl = `/${relativeDir.replace(/\\/g, "/")}/${fullName}`
  if (env.STORAGE_PUBLIC_BASE_URL?.trim()) {
    return `${env.STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, "")}${relativeUrl}`
  }
  return relativeUrl
}
