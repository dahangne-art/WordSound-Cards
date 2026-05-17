import "server-only"

import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"

import { persistImageBuffer } from "@/src/server/integrations/storage"
import { beijingYearMonth } from "@/src/server/utils/time"

function safeSegment(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "hotspot"
}

export async function persistMaskAsset(input: {
  pageId: string
  hotspotId: string
  maskPath: string
  cutoutPath?: string
  maskDirectorySegments?: string[]
  cutoutDirectorySegments?: string[]
}) {
  const { year, month } = beijingYearMonth()
  const hotspotId = safeSegment(input.hotspotId)
  const maskBuffer = await readFile(path.join(process.cwd(), input.maskPath))
  const maskUrl = await persistImageBuffer({
    buffer: maskBuffer,
    mediaType: "image/png",
    directorySegments: input.maskDirectorySegments ?? [
      "uploads",
      "layer-demo-masks",
      year,
      month,
      input.pageId,
    ],
    fileName: `${hotspotId}-mask`,
  })

  let cutoutUrl: string | undefined
  if (input.cutoutPath) {
    const cutoutBuffer = await readFile(path.join(process.cwd(), input.cutoutPath))
    cutoutUrl = await persistImageBuffer({
      buffer: cutoutBuffer,
      mediaType: "image/png",
      directorySegments: input.cutoutDirectorySegments ?? [
          "uploads",
          "layer-demo-cutouts",
          year,
          month,
          input.pageId,
        ],
      fileName: `${hotspotId}-cutout`,
    })
  }

  return {
    maskUrl,
    cutoutUrl,
  }
}

export async function persistAutoLabelMetadata(input: {
  pageId: string
  data: unknown
  directorySegments?: string[]
}) {
  const { year, month } = beijingYearMonth()
  const relativeDir = path.join(
    ...(input.directorySegments ?? ["uploads", "layer-demo-metadata", year, month]),
  )
  const absDir = path.join(process.cwd(), "public", relativeDir)
  await mkdir(absDir, { recursive: true })
  const fullName = `${input.pageId}.json`
  await writeFile(
    path.join(absDir, fullName),
    JSON.stringify(input.data, null, 2),
    "utf8",
  )
  return `/${relativeDir.replace(/\\/g, "/")}/${fullName}`
}

export async function readAutoLabelMetadata(input: {
  pageId: string
  directorySegments?: string[]
}) {
  const { year, month } = beijingYearMonth()
  const relativeDir = path.join(
    ...(input.directorySegments ?? ["uploads", "layer-demo-metadata", year, month]),
  )
  const fullName = `${input.pageId}.json`
  const absPath = path.join(process.cwd(), "public", relativeDir, fullName)
  try {
    return JSON.parse(await readFile(absPath, "utf8")) as unknown
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    throw error
  }
}
