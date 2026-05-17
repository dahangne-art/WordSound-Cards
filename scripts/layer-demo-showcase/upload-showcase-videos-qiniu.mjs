import { readFileSync } from "node:fs"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"

import qiniu from "qiniu"

const ROOT = process.cwd()
const SHOWCASE_DIR = path.join(ROOT, "public", "layer-demo-showcase", "security-tray")
const MANIFEST_PATH = path.join(SHOWCASE_DIR, "video-url-manifest.json")

function readLocalEnv() {
  try {
    return readFileSync(path.join(ROOT, ".env.local"), "utf8")
  } catch {
    return ""
  }
}

function parseEnvValue(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function loadEnv() {
  for (const line of readLocalEnv().split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = parseEnvValue(match[2])
    }
  }
}

function readEnv(name) {
  return process.env[name]?.trim() ?? ""
}

function requireEnv(name) {
  const value = readEnv(name)
  if (!value) throw new Error(`missing_env:${name}`)
  return value
}

function qiniuZone(region) {
  const normalized = region.trim().toLowerCase()
  if (!normalized || normalized === "auto") return null
  if (normalized === "z0" || normalized === "cn-east-1") return qiniu.zone.Zone_z0
  if (normalized === "cn-east-2" || normalized === "east-2") {
    return qiniu.zone.Zone_cn_east_2
  }
  if (normalized === "z1" || normalized === "cn-north-1") return qiniu.zone.Zone_z1
  if (normalized === "z2" || normalized === "cn-south-1") return qiniu.zone.Zone_z2
  if (normalized === "na0" || normalized === "us-north-1") return qiniu.zone.Zone_na0
  if (normalized === "as0" || normalized === "ap-southeast-1") return qiniu.zone.Zone_as0
  throw new Error(`unsupported_qiniu_region:${region}`)
}

function encodeObjectKey(key) {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

function publicUrlForKey(key) {
  return `${requireEnv("STORAGE_PUBLIC_BASE_URL").replace(/\/+$/, "")}/${encodeObjectKey(key)}`
}

function objectKeyFor(relativeFile) {
  return path.posix.join("layer-demo-showcase", "security-tray", relativeFile)
}

async function listMp4Files(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relativeName = prefix ? `${prefix}/${entry.name}` : entry.name
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...await listMp4Files(fullPath, relativeName))
      continue
    }
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".mp4")) {
      files.push(relativeName)
    }
  }
  return files.sort()
}

async function uploadVideo(input) {
  const bucket = requireEnv("STORAGE_BUCKET")
  const mac = new qiniu.auth.digest.Mac(
    requireEnv("STORAGE_ACCESS_KEY_ID"),
    requireEnv("STORAGE_SECRET_ACCESS_KEY"),
  )
  const putPolicy = new qiniu.rs.PutPolicy({
    scope: `${bucket}:${input.objectKey}`,
  })
  const uploadToken = putPolicy.uploadToken(mac)
  const zone = qiniuZone(readEnv("STORAGE_REGION") || "auto")
  const uploadConfig = new qiniu.conf.Config({
    useHttpsDomain: true,
    ...(zone ? { zone } : {}),
  })
  const uploader = new qiniu.form_up.FormUploader(uploadConfig)
  const putExtra = new qiniu.form_up.PutExtra()
  putExtra.mimeType = "video/mp4"
  const buffer = await readFile(input.filePath)
  const result = await uploader.put(uploadToken, input.objectKey, buffer, putExtra)
  if (!result.ok()) {
    const message =
      result.data?.error ||
      result.data?.error_code ||
      `status=${result.resp.statusCode}`
    throw new Error(`qiniu_upload_failed:${input.objectKey}:${message}`)
  }
  return {
    bytes: buffer.byteLength,
    url: publicUrlForKey(input.objectKey),
  }
}

loadEnv()

const uploadedAt = new Date().toISOString()
const files = {}
const videoFiles = await listMp4Files(SHOWCASE_DIR)

for (const relativeFile of videoFiles) {
  const filePath = path.join(SHOWCASE_DIR, ...relativeFile.split("/"))
  const objectKey = objectKeyFor(relativeFile)
  const uploaded = await uploadVideo({ filePath, objectKey })
  const entry = {
    url: uploaded.url,
    objectKey,
    bytes: uploaded.bytes,
    uploadedAt,
  }
  files[`/layer-demo-showcase/security-tray/${relativeFile}`] = entry
  files[`public/layer-demo-showcase/security-tray/${relativeFile}`] = entry
  console.log(`${relativeFile} -> ${uploaded.url}`)
}

await mkdir(path.dirname(MANIFEST_PATH), { recursive: true })
await writeFile(
  MANIFEST_PATH,
  JSON.stringify(
    {
      provider: "qiniu",
      uploadedAt,
      files,
    },
    null,
    2,
  ),
  "utf8",
)
console.log(`manifest ${MANIFEST_PATH}`)
