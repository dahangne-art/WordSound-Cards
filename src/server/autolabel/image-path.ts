import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { getFileExtension } from "@/src/server/integrations/storage/image-asset"

export async function writeAutoLabelSourceImage(input: {
  pageId: string
  buffer: Buffer
  mediaType: string
  workspaceDir: string
}) {
  const pageDir = path.join(process.cwd(), input.workspaceDir, input.pageId)
  await mkdir(pageDir, { recursive: true })
  const ext = getFileExtension(input.mediaType)
  const imagePath = path.join(pageDir, `source.${ext}`)
  await writeFile(imagePath, input.buffer)
  return {
    pageDir,
    imagePath,
  }
}

export function publicUrlToLocalPath(imageUrl: string) {
  if (!imageUrl.startsWith("/")) return null
  const cleanPath = imageUrl.split("?")[0]?.split("#")[0]
  if (!cleanPath) return null
  return path.join(process.cwd(), "public", cleanPath.replace(/^\/+/, ""))
}
