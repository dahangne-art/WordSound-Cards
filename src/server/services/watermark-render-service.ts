import "server-only"

import QRCode from "qrcode"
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

function escapeSvgText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function truncateText(value: string, maxLength: number) {
  const normalized = value.trim().replace(/\s+/g, " ")
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, Math.max(maxLength - 1, 1))}…`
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

async function renderQrDownloadImage(input: {
  baseAsset: ImageAsset
  topic: string
  audioCardUrl: string
}) {
  const baseBuffer = await sharp(input.baseAsset.buffer).rotate().png().toBuffer()
  const baseMeta = await sharp(baseBuffer).metadata()
  const imageWidth = baseMeta.width
  const imageHeight = baseMeta.height

  if (!imageWidth || !imageHeight) {
    throw new Error("原始图片尺寸读取失败")
  }

  const footerHeight = clamp(Math.round(imageHeight * 0.16), 120, 220)
  const horizontalPadding = clamp(Math.round(imageWidth * 0.04), 24, 64)
  const gap = clamp(Math.round(imageWidth * 0.025), 16, 36)
  const maxQrSizeByWidth = Math.max(imageWidth - horizontalPadding * 2, 48)
  const qrSize = Math.min(
    clamp(Math.round(footerHeight * 0.72), 88, 160),
    maxQrSizeByWidth,
  )
  const qrLeft = clamp(
    imageWidth - horizontalPadding - qrSize,
    horizontalPadding,
    Math.max(imageWidth - qrSize, horizontalPadding),
  )
  const qrTop = imageHeight + Math.round((footerHeight - qrSize) / 2)
  const textWidth = Math.max(qrLeft - gap - horizontalPadding, 120)
  const titleFontSize = clamp(Math.round(footerHeight * 0.2), 20, 32)
  const bodyFontSize = clamp(Math.round(footerHeight * 0.12), 14, 18)
  const captionFontSize = clamp(Math.round(footerHeight * 0.09), 11, 14)
  const titleMaxChars = Math.max(
    8,
    Math.floor(textWidth / (titleFontSize * 0.62)),
  )
  const topicLabel = truncateText(input.topic || "单词卡片", titleMaxChars)
  const qrRawBuffer = await QRCode.toBuffer(input.audioCardUrl, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: 1,
    scale: 8,
    color: {
      dark: "#111111",
      light: "#ffffff",
    },
  })
  const qrBuffer = await sharp(qrRawBuffer)
    .resize({
      width: qrSize,
      height: qrSize,
      fit: "contain",
      background: "#ffffff",
    })
    .png()
    .toBuffer()
  const footerSvg = Buffer.from(`
    <svg width="${imageWidth}" height="${footerHeight}" viewBox="0 0 ${imageWidth} ${footerHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${imageWidth}" height="${footerHeight}" fill="#ffffff"/>
      <line x1="0" y1="0.5" x2="${imageWidth}" y2="0.5" stroke="#e7e1d8" stroke-width="1"/>
      <text x="${horizontalPadding}" y="${Math.round(footerHeight * 0.36)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${titleFontSize}" font-weight="700" fill="#1f1b16">${escapeSvgText(topicLabel)}</text>
      <text x="${horizontalPadding}" y="${Math.round(footerHeight * 0.61)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${bodyFontSize}" font-weight="600" fill="#3b332a">长按扫码听发音</text>
      <text x="${horizontalPadding}" y="${Math.round(footerHeight * 0.79)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${captionFontSize}" fill="#7a6f63">打开这张单词卡的互动音频页面</text>
    </svg>
  `)

  return sharp({
    create: {
      width: imageWidth,
      height: imageHeight + footerHeight,
      channels: 4,
      background: "#ffffff",
    },
  })
    .composite([
      { input: baseBuffer, left: 0, top: 0 },
      { input: footerSvg, left: 0, top: imageHeight },
      { input: qrBuffer, left: qrLeft, top: qrTop },
    ])
    .png()
    .toBuffer()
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

export async function resolveGenerationQrDownloadAsset(
  record: GenerationRecordRow,
  user: UserRow,
  audioCardUrl: string,
) {
  const assetUrl = await resolveGenerationAssetUrl(record, user)
  const asset = await resolveImageAsset(assetUrl)
  const buffer = await renderQrDownloadImage({
    baseAsset: asset,
    topic: record.topic,
    audioCardUrl,
  })
  const fileName = `${sanitizeDownloadFileName(record.topic)}-qr.png`

  return {
    asset: {
      buffer,
      mediaType: "image/png",
    },
    fileName,
  }
}
