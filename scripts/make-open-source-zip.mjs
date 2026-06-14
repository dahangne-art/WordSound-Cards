import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { dirname } from "node:path"

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")
const distDir = path.join(root, "_release")
const stageDir = path.join(distDir, "open-source-stage")
const zipPath = path.join(distDir, "dancikapian-open-source-latest.zip")

const includeRoots = [
  ".dockerignore",
  ".env.example",
  "Dockerfile",
  "README.md",
  "app",
  "components",
  "components.json",
  "docker-compose.yml",
  "drizzle",
  "drizzle.config.ts",
  "hooks",
  "lib",
  "next-env.d.ts",
  "next.config.mjs",
  "package.json",
  "pnpm-lock.yaml",
  "postcss.config.mjs",
  "public",
  "scripts",
  "src",
  "start-mac.command",
  "start-windows.bat",
  "styles",
  "tsconfig.json",
  "types",
]

const ignoredPathSegments = new Set([
  ".git",
  ".next",
  ".omx",
  ".playwright-mcp",
  "_baota_release",
  "_baota_upload_tmp",
  "_release",
  "node_modules",
])

function shouldSkipPath(sourcePath) {
  const relative = path.relative(root, sourcePath)
  if (!relative || relative.startsWith("..")) return false

  const segments = relative.split(path.sep)
  if (segments.some((segment) => ignoredPathSegments.has(segment))) return true

  return (
    relative === ".env" ||
    relative === ".env.local" ||
    relative === path.join("public", "uploads") ||
    relative.startsWith(`public${path.sep}uploads${path.sep}`)
  )
}

async function copyRecursive(source, destination) {
  if (shouldSkipPath(source)) return

  const sourceStat = await stat(source)
  if (sourceStat.isDirectory()) {
    await mkdir(destination, { recursive: true })
    const entries = await readdir(source)
    for (const entry of entries) {
      await copyRecursive(path.join(source, entry), path.join(destination, entry))
    }
    return
  }

  if (!sourceStat.isFile()) return

  await mkdir(path.dirname(destination), { recursive: true })
  await copyFile(source, destination)
}

function listGitFiles() {
  return execFileSync("git", ["ls-files", "--", ...includeRoots], {
    cwd: root,
    encoding: "utf8",
  })
    .split(/\r?\n/)
    .map((file) => file.trim())
    .filter(Boolean)
}

async function createZip() {
  await rm(zipPath, { force: true })

  if (process.platform === "win32") {
    execFileSync("powershell", [
      "-NoProfile",
      "-Command",
      `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${zipPath}' -Force`,
    ], {
      stdio: "inherit",
    })
    return
  }

  execFileSync("zip", ["-qr", zipPath, "."], {
    cwd: stageDir,
    stdio: "inherit",
  })
}

await rm(stageDir, { recursive: true, force: true })
await mkdir(stageDir, { recursive: true })
await mkdir(distDir, { recursive: true })

for (const file of listGitFiles()) {
  await copyRecursive(path.join(root, file), path.join(stageDir, file))
}

await writeFile(
  path.join(stageDir, "_open_source_package_info.txt"),
  [
    `CreatedAt=${new Date().toISOString()}`,
    "This package is for local Docker / zip deployment.",
    "Run docker compose up, open http://localhost:3000, then save AI gateway settings.",
  ].join("\n"),
)

await createZip()

console.log(zipPath)
