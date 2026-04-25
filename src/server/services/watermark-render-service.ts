import "server-only"

import sharp from "sharp"
import { eq } from "drizzle-orm"

import { db } from "@/src/server/db"
import { generationRecords, users } from "@/src/server/db/schema"
import {
  persistGeneratedImage,
  persistImageBuffer,
} from "@/src/server/integrations/storage"
import {
  getFileExtension,
  resolveImageAsset,
  type ImageAsset,
} from "@/src/server/integrations/storage/image-asset"
import { nowIso } from "@/src/server/utils/time"
import { normalizeVipState } from "@/src/server/services/membership-service"

type GenerationRecordRow = typeof generationRecords.$inferSelect
type UserRow = typeof users.$inferSelect

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function shouldUseWatermark(record: GenerationRecordRow, user: UserRow) {
  const membership = normalizeVipState({
    vipTier: user.vipTier,
    vipExpireAt: user.vipExpireAt,
  })

  return Boolean(
    record.watermarkEnabled &&
      membership.isVipActive &&
      user.watermarkLogoUrl,
  )
}

function isLocalStoredAssetUrl(input: string | null | undefined) {
  return Boolean(input?.startsWith("/"))
}

function readGeneratedSourceUrl(record: GenerationRecordRow) {
  const generateResult = record.generateResult
  if (!generateResult || typeof generateResult !== "object") {
    return null
  }

  const imageUrl = (generateResult as Record<string, unknown>).imageUrl
  return typeof imageUrl === "string" && imageUrl.trim() ? imageUrl.trim() : null
}

async function canResolveStoredAsset(input: string | null | undefined) {
  if (!input) {
    return false
  }

  if (!isLocalStoredAssetUrl(input)) {
    return true
  }

  const asset = await resolveImageAsset(input).catch(() => null)
  return Boolean(asset)
}

async function recoverStoredBaseImageUrl(record: GenerationRecordRow) {
  const sourceUrl = readGeneratedSourceUrl(record)
  if (!sourceUrl) {
    return null
  }

  const imageUrl = await persistGeneratedImage(sourceUrl, record.generationNo)
  const now = nowIso()

  await db
    .update(generationRecords)
    .set({
      imageUrl,
      updatedAt: now,
    })
    .where(eq(generationRecords.id, record.id))

  return imageUrl
}

async function ensureBaseImageUrl(record: GenerationRecordRow) {
  if (!record.imageUrl) {
    throw new Error("生成图片尚未准备完成")
  }

  if (!isLocalStoredAssetUrl(record.imageUrl)) {
    return record.imageUrl
  }

  if (await canResolveStoredAsset(record.imageUrl)) {
    return record.imageUrl
  }

  const recoveredUrl = await recoverStoredBaseImageUrl(record)
  if (recoveredUrl) {
    return recoveredUrl
  }

  throw new Error("生成图片资源不存在，且无法从生成结果恢复")
}

function toVersionedDirectory(userId: number, watermarkVersion: number) {
  return [
    "uploads",
    "generated-watermarked",
    `u_${userId}`,
    `v_${watermarkVersion}`,
  ]
}

function sanitizeDownloadFileName(input: string) {
  const sanitized = input
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")

  return sanitized || "vocab-card"
}

async function buildWatermarkOverlay(
  logoAsset: ImageAsset,
  imageWidth: number,
  imageHeight: number,
  opacityPercent: number,
) {
  const logoWidth = clamp(Math.round(imageWidth * 0.055), 48, 72)
  const marginTop = clamp(Math.round(imageWidth * 0.015), 12, 24)
  const marginRight = clamp(Math.round(imageWidth * 0.015), 12, 24)
  const preparedLogoBuffer = await sharp(logoAsset.buffer)
    .rotate()
    .resize({ width: logoWidth, withoutEnlargement: false, fit: "contain" })
    .png()
    .toBuffer()
  const preparedLogoMeta = await sharp(preparedLogoBuffer).metadata()
  const preparedLogoWidth = preparedLogoMeta.width ?? logoWidth
  const preparedLogoHeight = preparedLogoMeta.height ?? logoWidth
  const left = Math.max(imageWidth - preparedLogoWidth - marginRight, 0)
  const top = Math.max(marginTop, 0)
  const opacity = clamp(opacityPercent, 0, 100) / 100
  const logoDataUrl = `data:image/png;base64,${preparedLogoBuffer.toString("base64")}`

  return Buffer.from(
    `
      <svg width="${imageWidth}" height="${imageHeight}" viewBox="0 0 ${imageWidth} ${imageHeight}" xmlns="http://www.w3.org/2000/svg">
        <image
          href="${logoDataUrl}"
          x="${left}"
          y="${top}"
          width="${preparedLogoWidth}"
          height="${preparedLogoHeight}"
          opacity="${opacity}"
        />
      </svg>
    `,
  )
}

async function renderAndPersistWatermarkedImage(
  record: GenerationRecordRow,
  user: UserRow,
) {
  if (!user.watermarkLogoUrl) {
    throw new Error("当前账号尚未上传机构 Logo")
  }

  const baseImageUrl = await ensureBaseImageUrl(record)
  const baseAsset = await resolveImageAsset(baseImageUrl)
  const logoAsset = await resolveImageAsset(user.watermarkLogoUrl)
  const baseMeta = await sharp(baseAsset.buffer).metadata()
  const imageWidth = baseMeta.width
  const imageHeight = baseMeta.height

  if (!imageWidth || !imageHeight) {
    throw new Error("原始图片尺寸读取失败")
  }

  const overlay = await buildWatermarkOverlay(
    logoAsset,
    imageWidth,
    imageHeight,
    user.watermarkOpacity ?? 35,
  )
  const buffer = await sharp(baseAsset.buffer)
    .rotate()
    .composite([{ input: overlay }])
    .png()
    .toBuffer()
  const watermarkVersion = user.watermarkVersion ?? 1
  const watermarkedImageUrl = await persistImageBuffer({
    buffer,
    mediaType: "image/png",
    directorySegments: toVersionedDirectory(record.userId, watermarkVersion),
    fileName: record.generationNo,
  })
  const now = nowIso()

  await db
    .update(generationRecords)
    .set({
      watermarkedImageUrl,
      watermarkRenderVersion: watermarkVersion,
      watermarkRenderedAt: now,
      updatedAt: now,
    })
    .where(eq(generationRecords.id, record.id))

  return watermarkedImageUrl
}

export async function resolveGenerationAssetUrl(
  record: GenerationRecordRow,
  user: UserRow,
) {
  const baseImageUrl = await ensureBaseImageUrl(record)
  const hydratedRecord =
    baseImageUrl === record.imageUrl
      ? record
      : {
          ...record,
          imageUrl: baseImageUrl,
        }

  if (!shouldUseWatermark(hydratedRecord, user)) {
    return baseImageUrl
  }

  const watermarkVersion = user.watermarkVersion ?? 1
  if (
    hydratedRecord.watermarkedImageUrl &&
    hydratedRecord.watermarkRenderVersion === watermarkVersion &&
    (await canResolveStoredAsset(hydratedRecord.watermarkedImageUrl))
  ) {
    return hydratedRecord.watermarkedImageUrl
  }

  return renderAndPersistWatermarkedImage(hydratedRecord, user)
}

export async function resolveGenerationDownloadAsset(
  record: GenerationRecordRow,
  user: UserRow,
) {
  const assetUrl = await resolveGenerationAssetUrl(record, user)
  const asset = await resolveImageAsset(assetUrl)
  const fileName = `${sanitizeDownloadFileName(record.topic)}.${getFileExtension(asset.mediaType)}`

  return {
    asset,
    fileName,
  }
}
