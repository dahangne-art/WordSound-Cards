"use client"

const AUDIO_EVENT_NAME = "openflipbook-audio-state"
const PRELOAD_LIMIT = 48
const MAX_REMOTE_WORD_COUNT = 5
const MIN_TTS_END_FALLBACK_MS = 900
const MAX_TTS_END_FALLBACK_MS = 4000
const PREFERRED_EDGE_VOICE_NAMES = [
  "Microsoft Aria Online (Natural) - English (United States)",
  "Microsoft Jenny Online (Natural) - English (United States)",
  "Microsoft Guy Online (Natural) - English (United States)",
  "Microsoft Ava Online (Natural) - English (United States)",
  "Microsoft Andrew Online (Natural) - English (United States)",
  "Microsoft Emma Online (Natural) - English (United States)",
  "Microsoft Brian Online (Natural) - English (United States)",
]

type PronunciationCacheEntry =
  | {
      status: "audio"
      url: string
    }
  | {
      status: "tts"
    }
  | {
      status: "pending"
      promise: Promise<PronunciationReadyEntry>
    }

type PronunciationReadyEntry = Exclude<
  PronunciationCacheEntry,
  { status: "pending" }
>

const pronunciationCache = new Map<string, PronunciationCacheEntry>()
let cachedPreferredVoice: SpeechSynthesisVoice | null | undefined

function normalizeAudioText(text: string) {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim()
}

function pronunciationCacheKey(text: string, type = "us") {
  return `${type}:${normalizeAudioText(text).toLowerCase()}`
}

function shouldUseBrowserTts(text: string) {
  const wordCount = text.split(" ").filter(Boolean).length
  return wordCount > MAX_REMOTE_WORD_COUNT || /[.!?。！？]/.test(text)
}

function emitAudioState(state: "playing" | "ended", text: string) {
  window.dispatchEvent(
    new CustomEvent(AUDIO_EVENT_NAME, {
      detail: {
        state,
        text,
      },
    }),
  )
}

function warmBrowserSpeech() {
  if (!("speechSynthesis" in window)) return
  window.speechSynthesis.getVoices()
}

function edgeVoiceScore(voice: SpeechSynthesisVoice) {
  const name = voice.name.toLowerCase()
  const lang = voice.lang.toLowerCase()
  let score = 0
  if (lang === "en-us") score += 40
  else if (lang.startsWith("en-")) score += 24
  if (name.includes("microsoft")) score += 30
  if (name.includes("online")) score += 18
  if (name.includes("natural")) score += 18
  if (name.includes("aria")) score += 14
  if (name.includes("jenny")) score += 12
  if (name.includes("ava")) score += 10
  if (name.includes("guy") || name.includes("andrew")) score += 8
  return score
}

function pickPreferredBrowserVoice() {
  if (!("speechSynthesis" in window)) return null
  if (cachedPreferredVoice !== undefined) return cachedPreferredVoice

  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) {
    cachedPreferredVoice = null
    return cachedPreferredVoice
  }

  const exactEdgeVoice = PREFERRED_EDGE_VOICE_NAMES
    .map((name) => voices.find((voice) => voice.name === name))
    .find(Boolean)
  if (exactEdgeVoice) {
    cachedPreferredVoice = exactEdgeVoice
    return cachedPreferredVoice
  }

  cachedPreferredVoice =
    voices
      .filter((voice) => voice.lang.toLowerCase().startsWith("en"))
      .sort((a, b) => edgeVoiceScore(b) - edgeVoiceScore(a))[0] ?? null
  return cachedPreferredVoice
}

function estimatedSpeechDurationMs(text: string) {
  const wordCount = text.split(/\s+/).filter(Boolean).length
  return Math.max(
    MIN_TTS_END_FALLBACK_MS,
    Math.min(MAX_TTS_END_FALLBACK_MS, 420 + wordCount * 430),
  )
}

function playBrowserSpeech(text: string) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    emitAudioState("ended", text)
    return false
  }
  warmBrowserSpeech()
  window.speechSynthesis.cancel()
  window.speechSynthesis.resume()
  const utterance = new SpeechSynthesisUtterance(text)
  const preferredVoice = pickPreferredBrowserVoice()
  if (preferredVoice) {
    utterance.voice = preferredVoice
    utterance.lang = preferredVoice.lang
  } else {
    utterance.lang = "en-US"
  }
  utterance.rate = 0.92
  let settled = false
  const endPlayback = () => {
    if (settled) return
    settled = true
    emitAudioState("ended", text)
  }
  const fallbackTimer = window.setTimeout(
    endPlayback,
    estimatedSpeechDurationMs(text),
  )
  utterance.addEventListener("start", () => emitAudioState("playing", text))
  utterance.addEventListener("end", () => {
    window.clearTimeout(fallbackTimer)
    endPlayback()
  })
  utterance.addEventListener("error", () => {
    window.clearTimeout(fallbackTimer)
    endPlayback()
  })
  emitAudioState("playing", text)
  try {
    window.speechSynthesis.speak(utterance)
    window.speechSynthesis.resume()
    window.setTimeout(() => window.speechSynthesis.resume(), 0)
    return true
  } catch {
    window.clearTimeout(fallbackTimer)
    endPlayback()
    return false
  }
}

export function playOpenFlipbookBrowserTts(text: string) {
  const trimmed = normalizeAudioText(text)
  if (!trimmed) return false
  return playBrowserSpeech(trimmed)
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  window.speechSynthesis.addEventListener("voiceschanged", () => {
    cachedPreferredVoice = undefined
    pickPreferredBrowserVoice()
  })
}

async function loadPronunciation(text: string): Promise<PronunciationReadyEntry> {
  const normalizedText = normalizeAudioText(text)
  const key = pronunciationCacheKey(normalizedText)
  const cached = pronunciationCache.get(key)
  if (cached?.status === "audio" || cached?.status === "tts") return cached
  if (cached?.status === "pending") return cached.promise

  if (shouldUseBrowserTts(normalizedText)) {
    const entry: PronunciationReadyEntry = { status: "tts" }
    pronunciationCache.set(key, entry)
    warmBrowserSpeech()
    return entry
  }

  const promise = fetch(
    `/api/pronunciation?word=${encodeURIComponent(normalizedText)}&type=us`,
  )
    .then(async (response): Promise<PronunciationReadyEntry> => {
      if (!response.ok) {
        warmBrowserSpeech()
        return { status: "tts" }
      }

      const contentType = response.headers.get("content-type") ?? ""
      if (!contentType.toLowerCase().includes("audio")) {
        warmBrowserSpeech()
        return { status: "tts" }
      }

      const blob = await response.blob()
      if (!blob.size) {
        warmBrowserSpeech()
        return { status: "tts" }
      }

      return {
        status: "audio",
        url: URL.createObjectURL(blob),
      }
    })
    .then((entry) => {
      pronunciationCache.set(key, entry)
      return entry
    })
    .catch((error) => {
      pronunciationCache.delete(key)
      throw error
    })

  pronunciationCache.set(key, { status: "pending", promise })
  return promise
}

async function playAudioUrl(text: string, audioUrl: string) {
  const audio = new Audio(audioUrl)
  audio.addEventListener("playing", () => emitAudioState("playing", text), { once: true })
  audio.addEventListener("ended", () => {
    emitAudioState("ended", text)
  }, { once: true })
  audio.addEventListener("error", () => {
    emitAudioState("ended", text)
  }, { once: true })
  await audio.play()
}

async function playYoudaoAudio(text: string) {
  const entry = await loadPronunciation(text)
  if (entry.status !== "audio") return false
  await playAudioUrl(text, entry.url)
  return true
}

export function preloadOpenFlipbookAudio(texts: string | string[]) {
  const values = Array.isArray(texts) ? texts : [texts]
  const uniqueTexts = Array.from(
    new Map(
      values
        .map((text) => normalizeAudioText(text))
        .filter(Boolean)
        .map((text) => [pronunciationCacheKey(text), text]),
    ).values(),
  ).slice(0, PRELOAD_LIMIT)

  for (const text of uniqueTexts) {
    const cached = pronunciationCache.get(pronunciationCacheKey(text))
    if (cached?.status === "audio" || cached?.status === "tts" || cached?.status === "pending") {
      continue
    }
    void loadPronunciation(text).catch(() => {
      warmBrowserSpeech()
    })
  }
}

export function playOpenFlipbookAudio(text: string) {
  const trimmed = normalizeAudioText(text)
  if (!trimmed) return false
  const cached = pronunciationCache.get(pronunciationCacheKey(trimmed))
  if (cached?.status === "audio") {
    void playAudioUrl(trimmed, cached.url).catch(() => playBrowserSpeech(trimmed))
    return true
  }
  if (cached?.status === "tts") {
    return playBrowserSpeech(trimmed)
  }
  if (cached?.status === "pending") {
    void cached.promise
      .then((entry) => {
        if (entry.status === "audio") {
          return playAudioUrl(trimmed, entry.url)
        }
        playBrowserSpeech(trimmed)
        return undefined
      })
      .catch(() => playBrowserSpeech(trimmed))
    return true
  }
  void playYoudaoAudio(trimmed)
    .then((played) => {
      if (!played) playBrowserSpeech(trimmed)
    })
    .catch(() => playBrowserSpeech(trimmed))
  return true
}
