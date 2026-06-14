import "server-only"

import { join } from "node:path"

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

const QR_DOWNLOAD_MASCOT_PATH = join(
  process.cwd(),
  "public",
  "ip-concepts",
  "gardener-bird",
  "qr-badge.png",
)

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

async function buildQrDownloadMascot(width: number, height: number) {
  const source = sharp(QR_DOWNLOAD_MASCOT_PATH).rotate()
  const meta = await source.metadata()

  if (!meta.width || !meta.height) {
    return null
  }

  const cropLeft = Math.round(meta.width * 0.05)
  const cropTop = Math.round(meta.height * 0.12)
  const cropWidth = Math.min(Math.round(meta.width * 0.86), meta.width - cropLeft)
  const cropHeight = Math.min(Math.round(meta.height * 0.78), meta.height - cropTop)
  const mask = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" rx="${clamp(Math.round(Math.min(width, height) * 0.2), 18, 30)}" fill="#ffffff"/>
    </svg>
  `)
  const image = await sharp(QR_DOWNLOAD_MASCOT_PATH)
    .rotate()
    .extract({
      left: cropLeft,
      top: cropTop,
      width: cropWidth,
      height: cropHeight,
    })
    .resize({
      width,
      height,
      fit: "cover",
      position: "center",
    })
    .png()
    .toBuffer()

  return sharp(image)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer()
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

  const footerHeight = clamp(Math.round(imageHeight * 0.22), 168, 280)
  const horizontalPadding = clamp(Math.round(imageWidth * 0.04), 24, 60)
  const verticalPadding = clamp(Math.round(footerHeight * 0.11), 18, 30)
  const gap = clamp(Math.round(imageWidth * 0.022), 14, 32)
  const contentHeight = footerHeight - verticalPadding * 2
  const compact = imageWidth < 700
  const mascotWidth = compact
    ? clamp(Math.round(footerHeight * 0.58), 86, 112)
    : clamp(Math.round(footerHeight * 0.7), 116, 156)
  const mascotHeight = compact
    ? clamp(Math.round(footerHeight * 0.54), 78, 104)
    : clamp(Math.round(footerHeight * 0.64), 106, 142)
  const qrCardWidth = clamp(Math.round(footerHeight * 0.78), 128, 196)
  const qrCardHeight = Math.min(
    clamp(Math.round(footerHeight * 0.76), 126, 196),
    contentHeight,
  )
  const maxQrSizeByCard = Math.max(
    Math.min(qrCardWidth - 28, qrCardHeight - 28),
    80,
  )
  const qrSize = Math.min(
    clamp(Math.round(footerHeight * 0.62), 96, 162),
    maxQrSizeByCard,
  )
  const mascotLeft = horizontalPadding
  const mascotTop = imageHeight + Math.round((footerHeight - mascotHeight) / 2)
  const qrCardLeft = imageWidth - horizontalPadding - qrCardWidth
  const qrCardTop = imageHeight + Math.round((footerHeight - qrCardHeight) / 2)
  const qrLeft = qrCardLeft + Math.round((qrCardWidth - qrSize) / 2)
  const qrTop = qrCardTop + Math.round((qrCardHeight - qrSize) / 2)
  const textLeft = mascotLeft + mascotWidth + gap
  const textWidth = Math.max(qrCardLeft - gap - textLeft, 120)
  const titleFontSize = compact
    ? clamp(Math.round(footerHeight * 0.16), 22, 28)
    : clamp(Math.round(footerHeight * 0.18), 28, 42)
  const bodyFontSize = compact
    ? clamp(Math.round(footerHeight * 0.08), 13, 16)
    : clamp(Math.round(footerHeight * 0.095), 16, 22)
  const captionFontSize = compact
    ? clamp(Math.round(footerHeight * 0.07), 11, 13)
    : clamp(Math.round(footerHeight * 0.075), 13, 16)
  const titleMaxChars = Math.max(
    8,
    Math.floor(textWidth / (captionFontSize * 0.82)),
  )
  const topicLabel = truncateText(input.topic || "单词卡片", titleMaxChars)
  const mascotBuffer = await buildQrDownloadMascot(mascotWidth, mascotHeight)
    .catch(() => null)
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
      <defs>
        <linearGradient id="qrFooterBg" x1="0" y1="0" x2="${imageWidth}" y2="${footerHeight}" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#fff7ea"/>
          <stop offset="0.58" stop-color="#fff3df"/>
          <stop offset="1" stop-color="#f7efe2"/>
        </linearGradient>
      </defs>
      <rect width="${imageWidth}" height="${footerHeight}" fill="url(#qrFooterBg)"/>
      <line x1="0" y1="0.5" x2="${imageWidth}" y2="0.5" stroke="#eadbc6" stroke-width="1.5"/>
      <path d="M0 ${Math.round(footerHeight * 0.18)} C ${Math.round(imageWidth * 0.22)} ${Math.round(footerHeight * 0.02)}, ${Math.round(imageWidth * 0.42)} ${Math.round(footerHeight * 0.36)}, ${Math.round(imageWidth * 0.66)} ${Math.round(footerHeight * 0.14)} S ${Math.round(imageWidth * 0.88)} ${Math.round(footerHeight * 0.18)}, ${imageWidth} ${Math.round(footerHeight * 0.05)}" fill="none" stroke="#2fb8a9" stroke-opacity="0.18" stroke-width="${clamp(Math.round(footerHeight * 0.018), 2, 5)}"/>
      ${mascotBuffer ? `<rect x="${mascotLeft - 5}" y="${Math.round((footerHeight - mascotHeight) / 2) - 5}" width="${mascotWidth + 10}" height="${mascotHeight + 10}" rx="${clamp(Math.round(mascotHeight * 0.22), 18, 32)}" fill="#ffffff" fill-opacity="0.76"/>
      <rect x="${mascotLeft - 2}" y="${Math.round((footerHeight - mascotHeight) / 2) - 2}" width="${mascotWidth + 4}" height="${mascotHeight + 4}" rx="${clamp(Math.round(mascotHeight * 0.2), 18, 30)}" fill="#ffe6c2"/>` : ""}
      <rect x="${textLeft}" y="${Math.round(verticalPadding + contentHeight * 0.02)}" width="${Math.max(textWidth, 1)}" height="${clamp(Math.round(footerHeight * 0.17), 28, 44)}" rx="${clamp(Math.round(footerHeight * 0.05), 8, 14)}" fill="#ffffff" fill-opacity="0.5"/>
      <rect x="${qrCardLeft}" y="${qrCardTop - imageHeight}" width="${qrCardWidth}" height="${qrCardHeight}" rx="${clamp(Math.round(qrCardHeight * 0.12), 14, 24)}" fill="#ffffff" stroke="#eadbc6" stroke-width="1.5"/>
      <text x="${textLeft + clamp(Math.round(textWidth * 0.025), 6, 14)}" y="${Math.round(verticalPadding + contentHeight * 0.24)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${titleFontSize}" font-weight="800" fill="#241b14">${compact ? "扫码听发音" : "扫码听单词发音"}</text>
      <text x="${textLeft + clamp(Math.round(textWidth * 0.025), 6, 14)}" y="${Math.round(verticalPadding + contentHeight * 0.5)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${bodyFontSize}" font-weight="700" fill="#2f6f67">${compact ? "打开互动词卡，点哪里读哪里" : "打开互动音频词卡，点哪里读哪里"}</text>
      <text x="${textLeft + clamp(Math.round(textWidth * 0.025), 6, 14)}" y="${Math.round(verticalPadding + contentHeight * 0.72)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${captionFontSize}" fill="#7a6045">适合课堂展示、课后复习、家长陪读</text>
      <text x="${textLeft + clamp(Math.round(textWidth * 0.025), 6, 14)}" y="${Math.round(verticalPadding + contentHeight * 0.91)}" font-family="Arial, 'Microsoft YaHei', sans-serif" font-size="${captionFontSize}" fill="#9a8061">本卡片：${escapeSvgText(topicLabel)}</text>
    </svg>
  `)
  const mascotFrameSvg = Buffer.from(`
    <svg width="${imageWidth}" height="${footerHeight}" viewBox="0 0 ${imageWidth} ${footerHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${mascotLeft}" y="${Math.round((footerHeight - mascotHeight) / 2)}" width="${mascotWidth}" height="${mascotHeight}" rx="${clamp(Math.round(mascotHeight * 0.2), 18, 30)}" fill="none" stroke="#f2d7b0" stroke-width="1.5"/>
    </svg>
  `)
  const composites: sharp.OverlayOptions[] = [
    { input: baseBuffer, left: 0, top: 0 },
    { input: footerSvg, left: 0, top: imageHeight },
  ]

  if (mascotBuffer) {
    composites.push({ input: mascotBuffer, left: mascotLeft, top: mascotTop })
    composites.push({ input: mascotFrameSvg, left: 0, top: imageHeight })
  }

  composites.push({ input: qrBuffer, left: qrLeft, top: qrTop })

  return sharp({
    create: {
      width: imageWidth,
      height: imageHeight + footerHeight,
      channels: 4,
      background: "#fff7ea",
    },
  })
    .composite(composites)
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
