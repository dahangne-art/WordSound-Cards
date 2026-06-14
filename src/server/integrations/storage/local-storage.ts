import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { env } from "@/src/server/env"
import { getLocalUploadsDir } from "@/src/server/config/local-paths"
import {
  getFileExtension,
  type ImageAsset,
  resolveImageAsset,
} from "@/src/server/integrations/storage/image-asset"
import { beijingYearMonth } from "@/src/server/utils/time"

type PersistImageBufferToLocalInput = ImageAsset & {
  directorySegments: string[]
  fileName: string
}

function buildPublicUrl(relativeDir: string, fileName: string) {
  const relativeUrl = `/${relativeDir.replace(/\\/g, "/")}/${fileName}`
  if (env.STORAGE_PUBLIC_BASE_URL?.trim()) {
    return `${env.STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, "")}${relativeUrl}`
  }
  return relativeUrl
}

export async function persistImageBufferToLocal(
  input: PersistImageBufferToLocalInput,
) {
  const relativeDir = path.join(...input.directorySegments)
  const storageSegments =
    input.directorySegments[0] === "uploads"
      ? input.directorySegments.slice(1)
      : input.directorySegments
  const absDir = path.join(getLocalUploadsDir(), ...storageSegments)
  await mkdir(absDir, { recursive: true })

  const ext = getFileExtension(input.mediaType)
  const fullName = `${input.fileName}.${ext}`
  const absPath = path.join(absDir, fullName)
  await writeFile(absPath, input.buffer)

  return buildPublicUrl(relativeDir, fullName)
}

export async function persistGeneratedImageToLocal(
  imageUrl: string,
  fileName: string,
) {
  const parsed = await resolveImageAsset(imageUrl)

  const { year, month } = beijingYearMonth()
  return persistImageBufferToLocal({
    buffer: parsed.buffer,
    mediaType: parsed.mediaType,
    directorySegments: [
      "uploads",
      "generated",
      year,
      month,
    ],
    fileName,
  })
}
