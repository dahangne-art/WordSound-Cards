import "server-only"

import path from "node:path"

import qiniu from "qiniu"

import { env } from "@/src/server/env"
import {
  getFileExtension,
  type ImageAsset,
  resolveImageAsset,
} from "@/src/server/integrations/storage/image-asset"
import { beijingYearMonth } from "@/src/server/utils/time"

function ensureQiniuStorageConfig() {
  if (!env.STORAGE_BUCKET?.trim()) {
    throw new Error("七牛云存储缺少 STORAGE_BUCKET")
  }

  if (!env.STORAGE_ACCESS_KEY_ID?.trim()) {
    throw new Error("七牛云存储缺少 STORAGE_ACCESS_KEY_ID")
  }

  if (!env.STORAGE_SECRET_ACCESS_KEY?.trim()) {
    throw new Error("七牛云存储缺少 STORAGE_SECRET_ACCESS_KEY")
  }

  if (!env.STORAGE_PUBLIC_BASE_URL?.trim()) {
    throw new Error("七牛云存储缺少 STORAGE_PUBLIC_BASE_URL")
  }
}

function getQiniuZone(region?: string) {
  const normalized = region?.trim().toLowerCase()

  if (!normalized || normalized === "auto") {
    return null
  }

  if (normalized === "z0" || normalized === "cn-east-1") {
    return qiniu.zone.Zone_z0
  }
  if (
    normalized === "cn-east-2" ||
    normalized === "east-2" ||
    normalized === "华东-浙江2" ||
    normalized === "华东浙江2"
  ) {
    return qiniu.zone.Zone_cn_east_2
  }
  if (normalized === "z1" || normalized === "cn-north-1") {
    return qiniu.zone.Zone_z1
  }
  if (normalized === "z2" || normalized === "cn-south-1") {
    return qiniu.zone.Zone_z2
  }
  if (normalized === "na0" || normalized === "us-north-1") {
    return qiniu.zone.Zone_na0
  }
  if (normalized === "as0" || normalized === "ap-southeast-1") {
    return qiniu.zone.Zone_as0
  }

  throw new Error(`不支持的七牛云存储区域：${region}`)
}

type PersistImageBufferToQiniuInput = ImageAsset & {
  directorySegments: string[]
  fileName: string
}

function buildObjectKey(
  directorySegments: string[],
  fileName: string,
  mediaType: string,
) {
  const ext = getFileExtension(mediaType)
  return path.posix.join(...directorySegments, `${fileName}.${ext}`)
}

function encodeObjectKey(key: string) {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

function buildPublicUrl(key: string) {
  const baseUrl = env.STORAGE_PUBLIC_BASE_URL!.trim().replace(/\/+$/, "")
  return `${baseUrl}/${encodeObjectKey(key)}`
}

export async function persistGeneratedImageToQiniu(
  imageUrl: string,
  fileName: string,
) {
  ensureQiniuStorageConfig()

  const asset = await resolveImageAsset(imageUrl)
  const { year, month } = beijingYearMonth()

  return persistImageBufferToQiniu({
    buffer: asset.buffer,
    mediaType: asset.mediaType,
    directorySegments: [
      "uploads",
      "generated",
      year,
      month,
    ],
    fileName,
  })
}

export async function persistImageBufferToQiniu(
  input: PersistImageBufferToQiniuInput,
) {
  ensureQiniuStorageConfig()

  const key = buildObjectKey(
    input.directorySegments,
    input.fileName,
    input.mediaType,
  )

  const mac = new qiniu.auth.digest.Mac(
    env.STORAGE_ACCESS_KEY_ID!,
    env.STORAGE_SECRET_ACCESS_KEY!,
  )

  const putPolicy = new qiniu.rs.PutPolicy({
    scope: `${env.STORAGE_BUCKET}:${key}`,
  })
  const uploadToken = putPolicy.uploadToken(mac)

  const zone = getQiniuZone(env.STORAGE_REGION)
  const config = new qiniu.conf.Config({
    useHttpsDomain: true,
    ...(zone ? { zone } : {}),
  })
  const uploader = new qiniu.form_up.FormUploader(config)
  const putExtra = new qiniu.form_up.PutExtra()
  putExtra.mimeType = input.mediaType

  const result = await uploader.put(uploadToken, key, input.buffer, putExtra)
  if (!result.ok()) {
    const message =
      result.data?.error ||
      result.data?.error_code ||
      `status=${result.resp.statusCode}`

    throw new Error(`七牛云上传失败：${message}`)
  }

  return buildPublicUrl(key)
}
