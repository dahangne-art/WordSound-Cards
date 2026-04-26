import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["192.168.3.46"],
  outputFileTracingRoot: __dirname,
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
