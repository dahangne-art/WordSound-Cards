import { ApiError } from "@/lib/api-client"
import type { QrDownloadUsage } from "@/types/user"

function parseContentDispositionFileName(value: string | null) {
  if (!value) return null

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1].trim())
  }

  const asciiMatch = value.match(/filename="?([^";]+)"?/i)
  return asciiMatch?.[1]?.trim() || null
}

async function readDownloadError(response: Response) {
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.toLowerCase().includes("application/json")) {
    const data = (await response.json().catch(() => null)) as
      | { message?: string }
      | null
    throw new ApiError(
      data?.message || `下载失败 (${response.status})`,
      response.status,
      data,
    )
  }

  const message = await response.text().catch(() => "")
  throw new ApiError(message || `下载失败 (${response.status})`, response.status)
}

export async function downloadFileFromResponse(url: string, fileName?: string) {
  const response = await fetch(url, {
    credentials: "same-origin",
  })
  if (!response.ok) {
    await readDownloadError(response)
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = objectUrl
  link.download =
    fileName ||
    parseContentDispositionFileName(response.headers.get("content-disposition")) ||
    "download"
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
}

export function toQrDownloadFileName(fileName: string) {
  return fileName.replace(/(\.[a-z0-9]{2,5})?$/i, "-qr.png")
}

export function getQrDownloadUsageLabel(usage?: QrDownloadUsage | null) {
  if (!usage) return "二维码图：免费 1 次，付费无限"
  if (usage.unlimited) return "二维码图：无限次"
  if ((usage.remaining ?? 0) <= 0) return "二维码图：已用完"

  return `二维码图：免费剩余 ${usage.remaining}/${usage.limit ?? 1} 次`
}
