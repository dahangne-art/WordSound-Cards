export function getGenerationAssetUrl(
  generationNo: string,
  mode: "preview" | "download" | "download-qr",
  watermark?:
    | number
    | null
    | {
        watermarkVersion?: number | null
        watermarkEnabled?: boolean | null
      },
) {
  const params = new URLSearchParams({ mode })
  const watermarkVersion =
    typeof watermark === "number"
      ? watermark
      : typeof watermark === "object" && watermark
        ? watermark.watermarkVersion
        : null
  const watermarkEnabled =
    typeof watermark === "object" && watermark
      ? watermark.watermarkEnabled
      : null

  if (watermarkVersion) {
    params.set("v", String(watermarkVersion))
  }
  if (typeof watermarkEnabled === "boolean") {
    params.set("wm", watermarkEnabled ? "1" : "0")
  }

  return `/api/generations/${generationNo}/asset?${params.toString()}`
}

export function getPublicAudioCardAssetUrl(generationNo: string) {
  return `/api/audio-cards/${encodeURIComponent(generationNo)}/asset`
}

export function getAudioCardPageUrl(
  generationNo: string,
  inviteCode?: string | null,
) {
  const path = `/audio-card/${encodeURIComponent(generationNo)}`
  const normalizedInviteCode = inviteCode?.trim()
  if (!normalizedInviteCode) return path

  const params = new URLSearchParams({ invite: normalizedInviteCode })
  return `${path}?${params.toString()}`
}
