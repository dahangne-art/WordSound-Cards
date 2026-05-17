import fs from "node:fs"
import path from "node:path"

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}

  const env = {}
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith("#")) continue

    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!match) continue

    let value = match[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    env[match[1]] = value
  }

  return env
}

function buildImageGenerationsUrl(baseUrl) {
  const normalized = baseUrl.replace(/\/+$/, "")
  return normalized.endsWith("/v1")
    ? `${normalized}/images/generations`
    : `${normalized}/v1/images/generations`
}

function countReturnedImages(data) {
  if (!data || typeof data !== "object") return 0

  const records = []
  if (Array.isArray(data.data)) records.push(...data.data)
  if (Array.isArray(data.images)) records.push(...data.images)

  return records.filter(
    (item) =>
      item &&
      typeof item === "object" &&
      (typeof item.url === "string" || typeof item.b64_json === "string"),
  ).length
}

async function main() {
  const env = {
    ...process.env,
    ...loadEnvFile(path.join(process.cwd(), ".env.local")),
  }

  const apiKey =
    env.FLX_IMAGE_API_KEY || env.OPENAI_IMAGE_API_KEY || env.GPT_IMAGE_API_KEY
  const baseUrl =
    env.FLX_IMAGE_BASE_URL ||
    env.OPENAI_IMAGE_BASE_URL ||
    env.GPT_IMAGE_BASE_URL ||
    "http://flxapi.cc"
  const model =
    env.FLX_IMAGE_MODEL || env.OPENAI_IMAGE_MODEL || env.GPT_IMAGE_MODEL || "gpt-image-2"
  const timeoutMs = Number.parseInt(
    env.OPENAI_IMAGE_MULTI_N_TIMEOUT_MS ||
      env.FLX_IMAGE_TIMEOUT_MS ||
      env.OPENAI_IMAGE_TIMEOUT_MS ||
      env.GPT_IMAGE_TIMEOUT_MS ||
      "300000",
    10,
  )
  const requestedCount = 4
  const endpoint = buildImageGenerationsUrl(baseUrl)

  if (!apiKey) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          reason: "missing FLX_IMAGE_API_KEY/OPENAI_IMAGE_API_KEY/GPT_IMAGE_API_KEY",
          requestedCount,
          returnedCount: 0,
          supportsMultiN: false,
        },
        null,
        2,
      ),
    )
    process.exitCode = 1
    return
  }

  const startedAt = Date.now()
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt:
        "Minimal API test image: a tiny blue circle centered on a plain white background.",
      size: "1024x1024",
      n: requestedCount,
    }),
    signal: AbortSignal.timeout(Number.isFinite(timeoutMs) ? timeoutMs : 300000),
  })

  const requestId =
    response.headers.get("x-request-id") ||
    response.headers.get("x-oneapi-request-id")
  const contentType = response.headers.get("content-type")
  const rawText = await response.text()
  let parsed = null
  try {
    parsed = JSON.parse(rawText)
  } catch {
    parsed = null
  }

  const returnedCount = countReturnedImages(parsed)
  const output = {
    ok: response.ok,
    status: response.status,
    endpointHost: new URL(endpoint).host,
    model,
    requestedCount,
    returnedCount,
    requestId,
    contentType,
    durationMs: Date.now() - startedAt,
    supportsMultiN: response.ok && returnedCount === requestedCount,
    error: response.ok
      ? null
      : parsed?.error?.message || parsed?.message || rawText.slice(0, 500),
  }

  console.log(JSON.stringify(output, null, 2))
}

main().catch((error) => {
  console.log(
    JSON.stringify(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        requestedCount: 4,
        returnedCount: 0,
        supportsMultiN: false,
      },
      null,
      2,
    ),
  )
  process.exitCode = 1
})
