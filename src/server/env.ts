import { existsSync, readFileSync } from "node:fs"

import { z } from "zod"

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  SESSION_COOKIE_NAME: z.string().default("word_cards_session"),
  SESSION_SECRET: z.string().min(16).default("dev-session-secret-change-me"),
  WX_APP_ID: z.string().optional(),
  WX_MCH_ID: z.string().optional(),
  WX_MCH_KEY: z.string().optional(),
  WX_API_V3_KEY: z.string().optional(),
  WX_PRIVATE_KEY: z.string().optional(),
  WX_PRIVATE_KEY_PATH: z.string().optional(),
  WX_SERIAL_NO: z.string().optional(),
  WX_PLATFORM_CERT: z.string().optional(),
  WX_PLATFORM_CERT_PATH: z.string().optional(),
  WX_NOTIFY_URL: z.string().optional(),
  ALLOW_DEV_PAYMENT_MOCK: z.string().optional(),
  NEXT_PUBLIC_ENABLE_DEV_PAYMENT_MOCK: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_REGION: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_PUBLIC_BASE_URL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  NEWAPI_API_KEY: z.string().optional(),
})

function readPemValue(raw?: string, path?: string) {
  if (raw?.trim()) {
    return raw.replace(/\\n/g, "\n")
  }

  if (path?.trim() && existsSync(path)) {
    return readFileSync(path, "utf8")
  }

  return null
}

const parsed = envSchema.parse(process.env)

export const env = {
  ...parsed,
  wxPrivateKeyPem: readPemValue(parsed.WX_PRIVATE_KEY, parsed.WX_PRIVATE_KEY_PATH),
  wxPlatformCertPem: readPemValue(
    parsed.WX_PLATFORM_CERT,
    parsed.WX_PLATFORM_CERT_PATH,
  ),
  wxNotifyUrl:
    parsed.WX_NOTIFY_URL || `${parsed.APP_BASE_URL}/api/payments/wechat/notify`,
  allowDevPaymentMock: parsed.ALLOW_DEV_PAYMENT_MOCK === "true",
} as const

export function isWechatPaymentConfigured() {
  const hasV2Config = Boolean(env.WX_APP_ID && env.WX_MCH_ID && env.WX_MCH_KEY)
  const hasV3Config = Boolean(
    env.WX_APP_ID &&
      env.WX_MCH_ID &&
      env.WX_API_V3_KEY &&
      env.WX_SERIAL_NO &&
      env.wxPrivateKeyPem &&
      env.wxPlatformCertPem,
  )

  return hasV2Config || hasV3Config
}

export function getWechatMode() {
  const hasV3Config = Boolean(
    env.WX_APP_ID &&
      env.WX_MCH_ID &&
      env.WX_API_V3_KEY &&
      env.WX_SERIAL_NO &&
      env.wxPrivateKeyPem &&
      env.wxPlatformCertPem,
  )

  if (hasV3Config) return "v3"

  return Boolean(
    env.WX_APP_ID && env.WX_MCH_ID && env.WX_MCH_KEY,
  )
    ? "v2"
    : "none"
}
