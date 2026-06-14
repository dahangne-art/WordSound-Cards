import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))

const generatedTraceExcludes = [
  ".git/**",
  ".gstack/**",
  ".idea/**",
  ".next/**",
  ".next-dev-logs/**",
  ".omx/**",
  ".playwright-mcp/**",
  ".venv*/**",
  "_baota_release/**",
  "_baota_upload_tmp/**",
  "_release*/**",
  "_vendor_cache/**",
  "data/**",
  "docs/**",
  "logs/**",
  "memory/**",
  "models/**",
  "public/uploads/**",
  "public/layer-demo-showcase/**",
  "public/openflipbook/sessions/**",
  "*.log",
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.webp",
  "*.tsbuildinfo",
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.3.46"],
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: __dirname,
  outputFileTracingExcludes: {
    "/**": generatedTraceExcludes,
    "/*": generatedTraceExcludes,
    "next-server": generatedTraceExcludes,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  webpack(config, { dev }) {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          "**/.git/**",
          "**/.next/**",
          "**/.omx/**",
          "**/.playwright-mcp/**",
          "**/_baota_release/**",
          "**/node_modules/**",
          "**/*.log",
          "**/*.tsbuildinfo",
          "**/*_PLAN.md",
          "**/*_CHECKLIST.md",
          "**/*-response.json",
          "**/*-payload.json",
          join(__dirname, "*.png").replaceAll("\\", "/"),
        ],
      }
    }

    return config
  },
  async headers() {
    return [
      {
        source: "/uploads/generated-watermarked/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/uploads/watermarks/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ]
  },
}

export default nextConfig
