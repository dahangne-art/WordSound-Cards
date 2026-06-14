import "server-only"

import path from "node:path"

export function getLocalUploadsDir() {
  const configured = process.env.LOCAL_UPLOADS_DIR?.trim()
  if (configured) {
    return path.resolve(process.cwd(), configured)
  }

  return path.resolve(process.cwd(), "public", "uploads")
}

export function resolveLocalUploadPath(segments: string[]) {
  const uploadsRoot = getLocalUploadsDir()
  const resolved = path.resolve(uploadsRoot, ...segments)
  const rootWithSep = `${uploadsRoot}${path.sep}`

  if (resolved !== uploadsRoot && !resolved.startsWith(rootWithSep)) {
    return null
  }

  return resolved
}
