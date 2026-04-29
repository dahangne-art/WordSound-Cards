import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { requireUser } from "@/src/server/auth/session"

export const dynamic = "force-dynamic"

function normalizeType(value: string | null) {
  if (value === "uk" || value === "1") return { label: "uk", youdaoType: 1 }
  return { label: "us", youdaoType: 2 }
}

function normalizeWord(value: string | null) {
  return (value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim()
}

function cacheFilePath(word: string, typeLabel: string) {
  const hash = createHash("sha1").update(`${typeLabel}:${word}`).digest("hex")
  return path.join(
    process.cwd(),
    "public",
    "uploads",
    "pronunciation-cache",
    typeLabel,
    `${hash}.mp3`,
  )
}

function getYoudaoUrl(word: string, youdaoType: number) {
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(
    word,
  )}&type=${youdaoType}`
}

function audioResponse(buffer: Buffer, cacheHit: boolean) {
  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Pronunciation-Cache": cacheHit ? "hit" : "miss",
    },
  })
}

export async function GET(request: Request) {
  try {
    await requireUser()
    const { searchParams } = new URL(request.url)
    const word = normalizeWord(searchParams.get("word"))
    const type = normalizeType(searchParams.get("type"))

    if (!word || word.length > 120) {
      return new Response("Invalid word", { status: 400 })
    }

    const filePath = cacheFilePath(word, type.label)
    const cached = await readFile(filePath).catch(() => null)
    if (cached?.length) {
      return audioResponse(cached, true)
    }

    const upstream = await fetch(getYoudaoUrl(word, type.youdaoType), {
      headers: {
        "User-Agent": "dancikapian-pronunciation-proxy/1.0",
      },
      signal: AbortSignal.timeout(15_000),
    })

    if (!upstream.ok) {
      return new Response("Pronunciation upstream failed", { status: 502 })
    }

    const contentType = upstream.headers.get("content-type") ?? ""
    const buffer = Buffer.from(await upstream.arrayBuffer())
    if (!buffer.length || !contentType.toLowerCase().includes("audio")) {
      return new Response("Pronunciation audio unavailable", { status: 502 })
    }

    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, buffer).catch(() => undefined)

    return audioResponse(buffer, false)
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return new Response("Unauthorized", { status: 401 })
    }

    console.warn("[pronunciation] proxy failed:", {
      error: error instanceof Error ? error.message : String(error),
    })
    return new Response("Pronunciation unavailable", { status: 500 })
  }
}
