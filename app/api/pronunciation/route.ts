import { createHash, randomBytes, randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import tls from "node:tls"

import { getLocalUploadsDir } from "@/src/server/config/local-paths"

export const dynamic = "force-dynamic"

const MISS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MISS_CACHE_VERSION = "edge-v2"
const MAX_YOUDAO_WORD_COUNT = 5
const EDGE_TTS_TIMEOUT_MS = 12_000
const EDGE_TTS_TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
const EDGE_TTS_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3"
const EDGE_TTS_CHROMIUM_FULL_VERSION = "143.0.3650.75"
const EDGE_TTS_SEC_MS_GEC_VERSION = `1-${EDGE_TTS_CHROMIUM_FULL_VERSION}`
const WINDOWS_FILETIME_EPOCH_SECONDS = 11644473600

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
    getLocalUploadsDir(),
    "pronunciation-cache",
    typeLabel,
    `${hash}.mp3`,
  )
}

function missCacheFilePath(word: string, typeLabel: string) {
  const hash = createHash("sha1").update(`${typeLabel}:${word}`).digest("hex")
  return path.join(
    getLocalUploadsDir(),
    "pronunciation-cache",
    typeLabel,
    `${MISS_CACHE_VERSION}-${hash}.miss.json`,
  )
}

function getYoudaoUrl(word: string, youdaoType: number) {
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(
    word,
  )}&type=${youdaoType}`
}

function shouldSkipYoudao(word: string) {
  const wordCount = word.split(" ").filter(Boolean).length
  return wordCount > MAX_YOUDAO_WORD_COUNT || /[.!?。！？]/.test(word)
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

async function isFreshMissCache(filePath: string) {
  const raw = await readFile(filePath, "utf8").catch(() => null)
  if (!raw) return false
  try {
    const data = JSON.parse(raw) as { checkedAt?: string }
    const checkedAt = data.checkedAt ? Date.parse(data.checkedAt) : Number.NaN
    return Number.isFinite(checkedAt) && Date.now() - checkedAt < MISS_CACHE_TTL_MS
  } catch {
    return false
  }
}

async function writeMissCache(filePath: string, reason: string) {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(
    filePath,
    JSON.stringify({
      checkedAt: new Date().toISOString(),
      reason,
    }),
  ).catch(() => undefined)
}

function unavailableAudioResponse(cacheHit: boolean) {
  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "X-Pronunciation-Cache": cacheHit ? "miss-hit" : "miss",
      "X-Pronunciation-Fallback": "browser-tts",
    },
  })
}

function edgeTtsVoiceName(typeLabel: string) {
  if (typeLabel === "uk") {
    return "en-GB-SoniaNeural"
  }
  return "en-US-AriaNeural"
}

function generateEdgeTtsSecMsGec() {
  let ticks = Date.now() / 1000 + WINDOWS_FILETIME_EPOCH_SECONDS
  ticks -= ticks % 300
  const windowsFiletimeTicks = Math.trunc(ticks * 10_000_000)
  return createHash("sha256")
    .update(`${windowsFiletimeTicks}${EDGE_TTS_TRUSTED_CLIENT_TOKEN}`, "ascii")
    .digest("hex")
    .toUpperCase()
}

function generateEdgeTtsMuid() {
  return randomUUID().replace(/-/g, "").toUpperCase()
}

function escapeSsml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function edgeTtsTimestamp() {
  return new Date().toISOString()
}

function edgeTtsRequestMessage(pathName: string, headers: Record<string, string>, body: string) {
  const headerText = Object.entries({
    "X-Timestamp": edgeTtsTimestamp(),
    ...headers,
    Path: pathName,
  })
    .map(([key, value]) => `${key}:${value}`)
    .join("\r\n")
  return `${headerText}\r\n\r\n${body}`
}

function extractEdgeTtsAudioChunk(buffer: Buffer) {
  if (buffer.length < 2) return null
  const headerLength = buffer.readUInt16BE(0)
  const audioOffset = headerLength + 2
  if (audioOffset > buffer.length) return null
  const audio = buffer.subarray(audioOffset)
  return audio.length ? audio : null
}

function encodeWebSocketFrame(input: string) {
  const payload = Buffer.from(input, "utf8")
  const mask = randomBytes(4)
  const payloadLength = payload.length
  let header: Buffer
  if (payloadLength < 126) {
    header = Buffer.alloc(2)
    header[1] = 0x80 | payloadLength
  } else if (payloadLength <= 0xffff) {
    header = Buffer.alloc(4)
    header[1] = 0x80 | 126
    header.writeUInt16BE(payloadLength, 2)
  } else {
    header = Buffer.alloc(10)
    header[1] = 0x80 | 127
    header.writeBigUInt64BE(BigInt(payloadLength), 2)
  }
  header[0] = 0x81
  const maskedPayload = Buffer.alloc(payloadLength)
  for (let index = 0; index < payloadLength; index += 1) {
    maskedPayload[index] = payload[index] ^ mask[index % 4]
  }
  return Buffer.concat([header, mask, maskedPayload])
}

function decodeWebSocketFrames(buffer: Buffer) {
  const frames: Array<{ opcode: number; payload: Buffer }> = []
  let offset = 0

  while (buffer.length - offset >= 2) {
    const first = buffer[offset]
    const second = buffer[offset + 1]
    const opcode = first & 0x0f
    const masked = (second & 0x80) !== 0
    let payloadLength = second & 0x7f
    let headerLength = 2

    if (payloadLength === 126) {
      if (buffer.length - offset < 4) break
      payloadLength = buffer.readUInt16BE(offset + 2)
      headerLength = 4
    } else if (payloadLength === 127) {
      if (buffer.length - offset < 10) break
      const longLength = buffer.readBigUInt64BE(offset + 2)
      if (longLength > BigInt(Number.MAX_SAFE_INTEGER)) break
      payloadLength = Number(longLength)
      headerLength = 10
    }

    const maskLength = masked ? 4 : 0
    const frameLength = headerLength + maskLength + payloadLength
    if (buffer.length - offset < frameLength) break

    const payloadStart = offset + headerLength + maskLength
    const payload = Buffer.from(
      buffer.subarray(payloadStart, payloadStart + payloadLength),
    )
    if (masked) {
      const mask = buffer.subarray(offset + headerLength, payloadStart)
      for (let index = 0; index < payload.length; index += 1) {
        payload[index] = payload[index] ^ mask[index % 4]
      }
    }

    frames.push({ opcode, payload })
    offset += frameLength
  }

  return {
    frames,
    remaining: buffer.subarray(offset),
  }
}

async function fetchEdgeTtsAudio(word: string, typeLabel: string) {
  const connectionId = randomUUID().replace(/-/g, "")
  const requestPath =
    "/consumer/speech/synthesize/readaloud/edge/v1" +
    `?TrustedClientToken=${EDGE_TTS_TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${generateEdgeTtsSecMsGec()}` +
    `&Sec-MS-GEC-Version=${EDGE_TTS_SEC_MS_GEC_VERSION}` +
    `&ConnectionId=${connectionId}`
  const voiceName = edgeTtsVoiceName(typeLabel)
  const lang = typeLabel === "uk" ? "en-GB" : "en-US"
  const ssml =
    `<speak version="1.0" xml:lang="${lang}" xmlns="http://www.w3.org/2001/10/synthesis">` +
    `<voice name="${escapeSsml(voiceName)}">${escapeSsml(word)}</voice>` +
    "</speak>"

  return await new Promise<Buffer | null>((resolve) => {
    let settled = false
    const chunks: Buffer[] = []
    let handshakeComplete = false
    let incoming = Buffer.alloc(0)
    const socket = tls.connect({
      host: "speech.platform.bing.com",
      port: 443,
      servername: "speech.platform.bing.com",
    })

    function finish(value: Buffer | null) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        socket.destroy()
      } catch {
        // Ignore close failures; the request is already resolved.
      }
      resolve(value)
    }

    const timer = setTimeout(() => finish(null), EDGE_TTS_TIMEOUT_MS)

    socket.once("secureConnect", () => {
      const webSocketKey = randomBytes(16).toString("base64")
      const handshake =
        `GET ${requestPath} HTTP/1.1\r\n` +
        "Host: speech.platform.bing.com\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Key: ${webSocketKey}\r\n` +
        "Sec-WebSocket-Version: 13\r\n" +
        "Pragma: no-cache\r\n" +
        "Cache-Control: no-cache\r\n" +
        "Origin: chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold\r\n" +
        "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0\r\n" +
        "Accept-Encoding: gzip, deflate, br, zstd\r\n" +
        "Accept-Language: en-US,en;q=0.9\r\n" +
        `Cookie: muid=${generateEdgeTtsMuid()};\r\n` +
        "\r\n"
      socket.write(handshake, "utf8")
    })

    function sendSynthesisRequest() {
      const speechConfig = {
        context: {
          synthesis: {
            audio: {
              metadataoptions: {
                sentenceBoundaryEnabled: "false",
                wordBoundaryEnabled: "false",
              },
              outputFormat: EDGE_TTS_OUTPUT_FORMAT,
            },
          },
        },
      }
      socket.write(
        encodeWebSocketFrame(
          edgeTtsRequestMessage(
            "speech.config",
            { "Content-Type": "application/json; charset=utf-8" },
            JSON.stringify(speechConfig),
          ),
        ),
      )
      socket.write(
        encodeWebSocketFrame(
          edgeTtsRequestMessage(
            "ssml",
            {
              "X-RequestId": connectionId,
              "Content-Type": "application/ssml+xml",
            },
            ssml,
          ),
        ),
      )
    }

    socket.on("data", (data) => {
      incoming = Buffer.concat([incoming, data])

      if (!handshakeComplete) {
        const headerEnd = incoming.indexOf("\r\n\r\n")
        if (headerEnd < 0) return
        const header = incoming.subarray(0, headerEnd).toString("utf8")
        if (!header.startsWith("HTTP/1.1 101")) {
          finish(null)
          return
        }
        handshakeComplete = true
        incoming = Buffer.from(incoming.subarray(headerEnd + 4))
        sendSynthesisRequest()
      }

      const decoded = decodeWebSocketFrames(incoming)
      incoming = Buffer.from(decoded.remaining)
      for (const frame of decoded.frames) {
        if (frame.opcode === 1) {
          const text = frame.payload.toString("utf8")
          if (text.includes("Path:turn.end")) {
            finish(chunks.length ? Buffer.concat(chunks) : null)
            return
          }
        } else if (frame.opcode === 2) {
          const audio = extractEdgeTtsAudioChunk(frame.payload)
          if (audio) chunks.push(audio)
        } else if (frame.opcode === 8) {
          finish(chunks.length ? Buffer.concat(chunks) : null)
          return
        }
      }
    })

    socket.once("error", () => finish(null))
    socket.once("close", () => {
      finish(chunks.length ? Buffer.concat(chunks) : null)
    })
  })
}

export async function GET(request: Request) {
  try {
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

    const missFilePath = missCacheFilePath(word, type.label)
    if (await isFreshMissCache(missFilePath)) {
      return unavailableAudioResponse(true)
    }

    let buffer: Buffer | null = null

    if (!shouldSkipYoudao(word)) {
      const upstream = await fetch(getYoudaoUrl(word, type.youdaoType), {
        headers: {
          "User-Agent": "dancikapian-pronunciation-proxy/1.0",
        },
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null)

      if (upstream?.ok) {
        const contentType = upstream.headers.get("content-type") ?? ""
        const upstreamBuffer = Buffer.from(await upstream.arrayBuffer())
        if (upstreamBuffer.length && contentType.toLowerCase().includes("audio")) {
          buffer = upstreamBuffer
        }
      }
    }

    if (!buffer) {
      buffer = await fetchEdgeTtsAudio(word, type.label)
    }

    if (!buffer?.length) {
      await writeMissCache(missFilePath, "edge_tts_unavailable")
      return unavailableAudioResponse(false)
    }

    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, buffer).catch(() => undefined)

    return audioResponse(buffer, false)
  } catch (error) {
    console.warn("[pronunciation] proxy failed:", {
      error: error instanceof Error ? error.message : String(error),
    })
    return new Response("Pronunciation unavailable", { status: 500 })
  }
}
