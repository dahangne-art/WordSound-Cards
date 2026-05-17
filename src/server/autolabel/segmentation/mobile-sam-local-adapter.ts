import "server-only"

import { access } from "node:fs/promises"

import { resolveProjectPath } from "@/src/server/autolabel/autolabel-config"
import { createSamLocalAdapter } from "@/src/server/autolabel/segmentation/sam-local-adapter"

export function createMobileSamLocalAdapter() {
  const adapter = createSamLocalAdapter()
  return {
    ...adapter,
    id: "mobile_sam",
    async isAvailable() {
      return access(resolveProjectPath("models/mobile-sam/mobile_sam.pt")).then(
        () => adapter.isAvailable(),
        () => false,
      )
    },
  }
}
