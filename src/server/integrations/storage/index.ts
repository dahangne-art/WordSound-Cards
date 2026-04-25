import "server-only"

import { env } from "@/src/server/env"
import { persistImageBufferToLocal, persistGeneratedImageToLocal } from "@/src/server/integrations/storage/local-storage"
import { persistImageBufferToQiniu, persistGeneratedImageToQiniu } from "@/src/server/integrations/storage/qiniu-storage"
import type { ImageAsset } from "@/src/server/integrations/storage/image-asset"

type PersistImageBufferInput = ImageAsset & {
  directorySegments: string[]
  fileName: string
}

export async function persistGeneratedImage(
  imageUrl: string,
  fileName: string,
) {
  if (env.STORAGE_PROVIDER === "qiniu") {
    return persistGeneratedImageToQiniu(imageUrl, fileName)
  }

  return persistGeneratedImageToLocal(imageUrl, fileName)
}

export async function persistImageBuffer(input: PersistImageBufferInput) {
  if (env.STORAGE_PROVIDER === "qiniu") {
    return persistImageBufferToQiniu(input)
  }

  return persistImageBufferToLocal(input)
}
