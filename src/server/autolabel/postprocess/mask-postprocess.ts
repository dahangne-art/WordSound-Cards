import "server-only"

export function describeMaskPostprocess(input: {
  blurRadius: number
  dilatePixels: number
  erodePixels: number
  minComponentArea: number
}) {
  return input
}
