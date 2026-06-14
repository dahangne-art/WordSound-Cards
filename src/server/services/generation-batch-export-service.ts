import "server-only"

import { rm } from "node:fs/promises"
import path from "node:path"

import { and, asc, desc, eq, lte } from "drizzle-orm"

import { db } from "@/src/server/db"
import { ensureDatabaseSchema } from "@/src/server/db/bootstrap"
import { getLocalUploadsDir } from "@/src/server/config/local-paths"
import {
  generationBatchExports,
  generationBatches,
  generationRecords,
  users,
} from "@/src/server/db/schema"
import { persistImageBuffer } from "@/src/server/integrations/storage"
import { getFileExtension } from "@/src/server/integrations/storage/image-asset"
import { normalizeVipState } from "@/src/server/services/membership-service"
import { resolveGenerationDownloadAsset } from "@/src/server/services/watermark-render-service"
import {
  serializeGenerationBatchExport,
} from "@/src/server/services/generation-batch-service"
import { createGenerationBatchExportNo } from "@/src/server/utils/id"
import { compactBeijingDate, nowIso, toBeijingSqlDateTime } from "@/src/server/utils/time"
import type { GenerationBatchExportMode } from "@/types/generator"

type GenerationRow = typeof generationRecords.$inferSelect
type UserRow = typeof users.$inferSelect
type BatchExportRow = typeof generationBatchExports.$inferSelect

const ZIP_UTF8_FLAG = 0x0800
const EXPORT_EXPIRE_DAYS = 7

function normalizeExportMode(mode?: string | null): GenerationBatchExportMode {
  return mode === "selected" ? "selected" : "all_success"
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function getSelectedVariants(batch: typeof generationBatches.$inferSelect) {
  const payload =
    batch.inputPayload && typeof batch.inputPayload === "object"
      ? batch.inputPayload
      : {}
  const raw = payload.selectedVariants
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {} as Record<string, string>
  }
  return Object.fromEntries(
    Object.entries(raw)
      .map(([key, value]) => [key, asString(value)] as const)
      .filter((entry): entry is [string, string] => Boolean(entry[1])),
  )
}

function buildCrc32Table() {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value >>> 0
  }
  return table
}

const CRC32_TABLE = buildCrc32Table()

function crc32(buffer: Buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function writeUInt16(value: number) {
  const buffer = Buffer.allocUnsafe(2)
  buffer.writeUInt16LE(value)
  return buffer
}

function writeUInt32(value: number) {
  const buffer = Buffer.allocUnsafe(4)
  buffer.writeUInt32LE(value >>> 0)
  return buffer
}

function normalizeZipEntryName(name: string, mediaType: string) {
  const ext = getFileExtension(mediaType)
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
  const fallback = cleaned || "vocab-card"
  const withoutExt = fallback.replace(/\.[a-z0-9]{2,5}$/i, "")
  return `${withoutExt}.${ext}`
}

function buildUniqueEntryName(
  usedNames: Set<string>,
  preferredName: string,
  mediaType: string,
) {
  const normalized = normalizeZipEntryName(preferredName, mediaType)
  if (!usedNames.has(normalized)) {
    usedNames.add(normalized)
    return normalized
  }

  const ext = getFileExtension(mediaType)
  const base = normalized.replace(/\.[a-z0-9]{2,5}$/i, "")
  for (let index = 2; ; index += 1) {
    const candidate = `${base}-${index}.${ext}`
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate)
      return candidate
    }
  }
}

function createZip(files: Array<{ name: string; buffer: Buffer }>) {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const nameBuffer = Buffer.from(file.name, "utf8")
    const checksum = crc32(file.buffer)
    const localHeader = Buffer.concat([
      writeUInt32(0x04034b50),
      writeUInt16(20),
      writeUInt16(ZIP_UTF8_FLAG),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt32(checksum),
      writeUInt32(file.buffer.length),
      writeUInt32(file.buffer.length),
      writeUInt16(nameBuffer.length),
      writeUInt16(0),
      nameBuffer,
    ])
    localParts.push(localHeader, file.buffer)

    const centralHeader = Buffer.concat([
      writeUInt32(0x02014b50),
      writeUInt16(20),
      writeUInt16(20),
      writeUInt16(ZIP_UTF8_FLAG),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt32(checksum),
      writeUInt32(file.buffer.length),
      writeUInt32(file.buffer.length),
      writeUInt16(nameBuffer.length),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt16(0),
      writeUInt32(0),
      writeUInt32(offset),
      nameBuffer,
    ])
    centralParts.push(centralHeader)
    offset += localHeader.length + file.buffer.length
  }

  const centralDirectory = Buffer.concat(centralParts)
  const endRecord = Buffer.concat([
    writeUInt32(0x06054b50),
    writeUInt16(0),
    writeUInt16(0),
    writeUInt16(files.length),
    writeUInt16(files.length),
    writeUInt32(centralDirectory.length),
    writeUInt32(offset),
    writeUInt16(0),
  ])

  return Buffer.concat([...localParts, centralDirectory, endRecord])
}

function daysAgoSql(days: number) {
  return toBeijingSqlDateTime(
    new Date(Date.now() - days * 24 * 60 * 60 * 1000),
  )
}

async function getExportRows(input: {
  batchNo: string
  exportNo: string
  userId?: number
}) {
  const conditions = [
    eq(generationBatches.batchNo, input.batchNo),
    eq(generationBatchExports.exportNo, input.exportNo),
  ]
  if (typeof input.userId === "number") {
    conditions.push(eq(generationBatchExports.userId, input.userId))
  }

  const [row] = await db
    .select({
      batch: generationBatches,
      exportRow: generationBatchExports,
    })
    .from(generationBatchExports)
    .innerJoin(generationBatches, eq(generationBatches.id, generationBatchExports.batchId))
    .where(and(...conditions))
    .limit(1)

  return row ?? null
}

async function listBatchExportItems(
  batch: typeof generationBatches.$inferSelect,
  mode: GenerationBatchExportMode,
) {
  const items = await db
    .select()
    .from(generationRecords)
    .where(
      and(
        eq(generationRecords.batchId, batch.id),
        eq(generationRecords.status, "success"),
      ),
    )
    .orderBy(asc(generationRecords.batchIndex), asc(generationRecords.variantIndex))

  if (mode === "all_success") {
    return items
  }

  const selectedVariants = getSelectedVariants(batch)
  const groups = new Map<number, GenerationRow[]>()
  for (const item of items) {
    const batchIndex = item.batchIndex ?? 0
    const current = groups.get(batchIndex)
    if (current) current.push(item)
    else groups.set(batchIndex, [item])
  }

  return Array.from(groups.entries())
    .sort(([left], [right]) => left - right)
    .map(([batchIndex, groupItems]) => {
      const selectedGenerationNo = selectedVariants[String(batchIndex)]
      return (
        groupItems.find((item) => item.generationNo === selectedGenerationNo) ??
        groupItems[0]!
      )
    })
    .filter(Boolean)
}

function getExportEntryBaseName(
  item: GenerationRow,
  mode: GenerationBatchExportMode,
) {
  const batchIndex = String(item.batchIndex ?? 0).padStart(2, "0")
  if (mode === "selected") {
    return `${batchIndex}-${item.topic}`
  }

  const variantIndex = String(item.variantIndex ?? 1).padStart(2, "0")
  return `${batchIndex}-${variantIndex}-${item.topic}`
}

export async function createGenerationBatchExport(input: {
  batchNo: string
  user: UserRow
  mode?: GenerationBatchExportMode
}) {
  await ensureDatabaseSchema()

  const [batch] = await db
    .select()
    .from(generationBatches)
    .where(
      and(
        eq(generationBatches.batchNo, input.batchNo),
        eq(generationBatches.userId, input.user.id),
      ),
    )
    .limit(1)

  if (!batch) {
    throw new Error("批次不存在")
  }

  const mode = input.mode ? normalizeExportMode(input.mode) : "selected"
  const exportItems = await listBatchExportItems(batch, mode)
  const successItemCount = exportItems.length
  if (successItemCount <= 0) {
    throw new Error(
      mode === "selected"
        ? "当前批次还没有可导出的已选图片"
        : "当前批次还没有可导出的完成图片",
    )
  }

  const watermarkEnabled = Boolean(batch.watermarkEnabled)
  const membership = normalizeVipState({
    vipTier: input.user.vipTier,
    vipExpireAt: input.user.vipExpireAt,
  })
  const canRenderWatermark = Boolean(
    watermarkEnabled && membership.isVipActive && input.user.watermarkLogoUrl,
  )
  const watermarkVersion = canRenderWatermark ? input.user.watermarkVersion ?? 1 : 0
  const [existing] = await db
    .select()
    .from(generationBatchExports)
    .where(
      and(
        eq(generationBatchExports.batchId, batch.id),
        eq(generationBatchExports.userId, input.user.id),
        eq(generationBatchExports.watermarkEnabled, watermarkEnabled ? 1 : 0),
        eq(generationBatchExports.watermarkVersion, watermarkVersion),
        eq(generationBatchExports.itemCount, successItemCount),
        eq(generationBatchExports.exportMode, mode),
      ),
    )
    .orderBy(desc(generationBatchExports.createdAt))
    .limit(1)

  if (
    mode === "all_success" &&
    existing &&
    (existing.status === "success" || existing.status === "processing") &&
    (existing.status === "processing" || existing.fileUrl)
  ) {
    return {
      exportRecord: serializeGenerationBatchExport(existing, batch.batchNo),
      shouldProcess: false,
    }
  }

  const now = nowIso()
  const exportNo = createGenerationBatchExportNo()
  await db.insert(generationBatchExports).values({
    exportNo,
    batchId: batch.id,
    userId: input.user.id,
    status: "processing",
    exportMode: mode,
    fileUrl: null,
    fileSize: null,
    itemCount: successItemCount,
    watermarkEnabled: watermarkEnabled ? 1 : 0,
    watermarkVersion,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  })

  const [created] = await db
    .select()
    .from(generationBatchExports)
    .where(eq(generationBatchExports.exportNo, exportNo))
    .limit(1)

  if (!created) {
    throw new Error("导出任务创建失败")
  }

  return {
    exportRecord: serializeGenerationBatchExport(created, batch.batchNo),
    shouldProcess: true,
  }
}

export async function processGenerationBatchExport(exportNo: string) {
  await ensureDatabaseSchema()

  const claimed = await db.transaction(async (tx) => {
    const [exportRow] = await tx
      .select()
      .from(generationBatchExports)
      .where(eq(generationBatchExports.exportNo, exportNo))
      .limit(1)
      .for("update")

    if (!exportRow) {
      throw new Error("导出任务不存在")
    }

    if (exportRow.status !== "processing") {
      return {
        exportRow,
        shouldProcess: false,
      }
    }

    await tx
      .update(generationBatchExports)
      .set({
        updatedAt: nowIso(),
      })
      .where(eq(generationBatchExports.id, exportRow.id))

    return {
      exportRow,
      shouldProcess: true,
    }
  })

  if (!claimed.shouldProcess) {
    return claimed.exportRow
  }

  const exportRow = claimed.exportRow

  try {
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, exportRow.batchId))
      .limit(1)
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, exportRow.userId))
      .limit(1)

    if (!batch || !user) {
      throw new Error("导出上下文不存在")
    }

    const mode = normalizeExportMode(exportRow.exportMode)
    const items = await listBatchExportItems(batch, mode)

    if (!items.length) {
      throw new Error("当前批次没有可导出的完成图片")
    }

    const usedNames = new Set<string>()
    const files: Array<{ name: string; buffer: Buffer }> = []

    for (const item of items) {
      const { asset, fileName } = await resolveGenerationDownloadAsset(
        item as GenerationRow,
        user,
      )
      const entryName = buildUniqueEntryName(
        usedNames,
        getExportEntryBaseName(item, mode) || item.downloadFileName || fileName,
        asset.mediaType,
      )
      files.push({
        name: entryName,
        buffer: asset.buffer,
      })
    }

    const zipBuffer = createZip(files)
    const membership = normalizeVipState({
      vipTier: user.vipTier,
      vipExpireAt: user.vipExpireAt,
    })
    const watermarkVersion =
      exportRow.watermarkEnabled && membership.isVipActive && user.watermarkLogoUrl
        ? user.watermarkVersion ?? 1
        : 0
    const fileUrl = await persistImageBuffer({
      buffer: zipBuffer,
      mediaType: "application/zip",
      directorySegments: [
        "uploads",
        "batch-exports",
        `u_${exportRow.userId}`,
        batch.batchNo,
      ],
      fileName: exportRow.exportNo,
    })

    const now = nowIso()
    await db
      .update(generationBatchExports)
      .set({
        status: "success",
        fileUrl,
        fileSize: zipBuffer.length,
        itemCount: files.length,
        watermarkVersion,
        errorMessage: null,
        updatedAt: now,
      })
      .where(eq(generationBatchExports.id, exportRow.id))
  } catch (error) {
    await db
      .update(generationBatchExports)
      .set({
        status: "failed",
        errorMessage: error instanceof Error ? error.message : "导出失败",
        updatedAt: nowIso(),
      })
      .where(eq(generationBatchExports.id, exportRow.id))
    throw error
  }

  const [finalRecord] = await db
    .select()
    .from(generationBatchExports)
    .where(eq(generationBatchExports.id, exportRow.id))
    .limit(1)

  if (!finalRecord) {
    throw new Error("导出任务读取失败")
  }

  return finalRecord
}

export async function getGenerationBatchExport(input: {
  batchNo: string
  exportNo: string
  userId: number
}) {
  await ensureDatabaseSchema()

  const row = await getExportRows(input)
  if (!row) return null

  return serializeGenerationBatchExport(row.exportRow, row.batch.batchNo)
}

export async function getGenerationBatchExportAsset(input: {
  batchNo: string
  exportNo: string
  userId: number
}) {
  await ensureDatabaseSchema()

  const row = await getExportRows(input)
  if (!row) return null
  if (row.exportRow.status !== "success" || !row.exportRow.fileUrl) {
    throw new Error("导出文件尚未准备完成")
  }

  return {
    batch: row.batch,
    exportRow: row.exportRow,
  }
}

export async function listProcessingBatchExports(limit = 20) {
  return db
    .select()
    .from(generationBatchExports)
    .where(eq(generationBatchExports.status, "processing"))
    .orderBy(asc(generationBatchExports.updatedAt))
    .limit(limit)
}

function resolveLocalPublicFilePath(fileUrl: string | null) {
  if (!fileUrl) return null

  let pathname = fileUrl
  if (/^https?:\/\//i.test(fileUrl)) {
    pathname = new URL(fileUrl).pathname
  }

  if (!pathname.startsWith("/uploads/")) {
    return null
  }

  const segments = pathname.split("/").filter(Boolean)
  if (segments[0] !== "uploads") return null

  return path.join(getLocalUploadsDir(), ...segments.slice(1))
}

export async function cleanupExpiredGenerationBatchExports(
  days = EXPORT_EXPIRE_DAYS,
) {
  const cutoff = daysAgoSql(days)
  const rows = await db
    .select()
    .from(generationBatchExports)
    .where(
      and(
        eq(generationBatchExports.status, "success"),
        lte(generationBatchExports.createdAt, cutoff),
      ),
    )
    .limit(50)

  for (const row of rows) {
    const localPath = resolveLocalPublicFilePath(row.fileUrl)
    if (localPath) {
      await rm(localPath, { force: true }).catch(() => null)
    }

    await db
      .update(generationBatchExports)
      .set({
        status: "expired",
        fileUrl: null,
        errorMessage: "导出文件已过期，请重新导出",
        updatedAt: nowIso(),
      })
      .where(eq(generationBatchExports.id, row.id))
  }

  return rows.length
}

export function buildBatchExportDownloadFileName(input: {
  batchNo: string
  exportNo: string
  mode?: string | null
  createdAt?: string | null
}) {
  const date = input.createdAt
    ? input.createdAt.slice(0, 10).replace(/\D/g, "")
    : compactBeijingDate()
  const mode = input.mode === "selected" ? "selected" : "all"
  return `${input.batchNo}-${mode}-${date}-${input.exportNo}.zip`
}
