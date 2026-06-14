import "server-only"

import { readFile } from "node:fs/promises"
import path from "node:path"

import { getLocalUploadsDir } from "@/src/server/config/local-paths"

export type ImageAsset = {
  buffer: Buffer
  mediaType: string
}

function ensureBufferFromDataUrl(input: string): ImageAsset | null {
  const match = input.match(/^data:(.+?);base64,(.+)$/)
  if (!match) return null

  return {
    mediaType: match[1] ?? "image/png",
    buffer: Buffer.from(match[2] ?? "", "base64"),
  }
}

function inferMediaTypeFromUrl(url: string) {
  const normalized = url.toLowerCase()
  if (normalized.endsWith(".png")) return "image/png"
  if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) {
    return "image/jpeg"
  }
  if (normalized.endsWith(".webp")) return "image/webp"
  if (normalized.endsWith(".svg")) return "image/svg+xml"
  return "application/octet-stream"
}

async function resolveLocalPublicImageAsset(input: string): Promise<ImageAsset | null> {
  if (!input.startsWith("/")) {
    return null
  }

  const normalizedPath = input.split("?")[0]?.split("#")[0]
  if (!normalizedPath) {
    return null
  }

  const relativeSegments = normalizedPath.replace(/^\/+/, "").split("/")
  const absPath =
    relativeSegments[0] === "uploads"
      ? path.join(getLocalUploadsDir(), ...relativeSegments.slice(1))
      : path.join(process.cwd(), "public", ...relativeSegments)

  const buffer = await readFile(absPath)
  return {
    buffer,
    mediaType: inferMediaTypeFromUrl(normalizedPath),
  }
}

export function getFileExtension(mediaType: string) {
  if (mediaType.includes("png")) return "png"
  if (mediaType.includes("jpeg") || mediaType.includes("jpg")) return "jpg"
  if (mediaType.includes("webp")) return "webp"
  if (mediaType.includes("svg")) return "svg"
  if (mediaType.includes("zip")) return "zip"
  return "bin"
}

export async function resolveImageAsset(input: string): Promise<ImageAsset> {
  const parsed = ensureBufferFromDataUrl(input)
  if (parsed) {
    return parsed
  }

  if (input.startsWith("/")) {
    const localAsset = await resolveLocalPublicImageAsset(input).catch(() => null)
    if (localAsset) {
      return localAsset
    }

    throw new Error("本地图片资源不存在")
  }

  const response = await fetch(input)
  if (!response.ok) {
    throw new Error(`图片下载失败 (${response.status})`)
  }

  const arrayBuffer = await response.arrayBuffer()
  const contentType = response.headers.get("content-type")?.trim()
  const inferredMediaType = inferMediaTypeFromUrl(input)

  return {
    buffer: Buffer.from(arrayBuffer),
    mediaType:
      !contentType || contentType === "application/octet-stream"
        ? inferredMediaType
        : contentType,
  }
}
