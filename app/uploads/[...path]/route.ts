import { readFile, stat } from "node:fs/promises"
import path from "node:path"

import { notFound } from "next/navigation"

import { resolveLocalUploadPath } from "@/src/server/config/local-paths"

function getMediaType(filePath: string) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === ".png") return "image/png"
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg"
  if (ext === ".webp") return "image/webp"
  if (ext === ".svg") return "image/svg+xml"
  if (ext === ".gif") return "image/gif"
  if (ext === ".zip") return "application/zip"
  return "application/octet-stream"
}

function resolveUploadPath(segments: string[]) {
  return resolveLocalUploadPath(segments)
}

async function getUploadFile(
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path: segments = [] } = await context.params
  const filePath = resolveUploadPath(segments)
  if (!filePath) notFound()

  const fileStat = await stat(filePath).catch(() => null)
  if (!fileStat?.isFile()) notFound()

  return { filePath, fileStat }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { filePath, fileStat } = await getUploadFile(context)
  const body = await readFile(filePath)

  return new Response(body, {
    headers: {
      "Content-Type": getMediaType(filePath),
      "Content-Length": String(fileStat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  })
}

export async function HEAD(
  _request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { filePath, fileStat } = await getUploadFile(context)

  return new Response(null, {
    headers: {
      "Content-Type": getMediaType(filePath),
      "Content-Length": String(fileStat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  })
}
