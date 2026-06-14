import { existsSync, readFileSync } from "node:fs"

import { z } from "zod"

import { readLocalRuntimeEnv } from "@/src/server/config/local-app-settings"

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  SESSION_COOKIE_NAME: z.string().default("word_cards_session"),
  SESSION_SECRET: z.string().min(16).default("dev-session-secret-change-me"),
  WX_APP_ID: z.string().optional(),
  WX_APP_SECRET: z.string().optional(),
  WX_MCH_ID: z.string().optional(),
  WX_MCH_KEY: z.string().optional(),
  WX_API_V3_KEY: z.string().optional(),
  WX_PRIVATE_KEY: z.string().optional(),
  WX_PRIVATE_KEY_PATH: z.string().optional(),
  WX_SERIAL_NO: z.string().optional(),
  WX_PLATFORM_CERT: z.string().optional(),
  WX_PLATFORM_CERT_PATH: z.string().optional(),
  WX_FORCE_MODE: z.enum(["auto", "v2", "v3"]).optional(),
  WX_NOTIFY_URL: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local", "qiniu", "s3"]).default("local"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_REGION: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_PUBLIC_BASE_URL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  NEWAPI_API_KEY: z.string().optional(),
  PRIMARY_IMAGE_API_URL: z.string().optional(),
  PRIMARY_IMAGE_API_MODEL: z.string().optional(),
  PRIMARY_IMAGE_API_TIMEOUT_MS: z.string().optional(),
  OCR_ENABLED: z.string().optional(),
  OCR_PYTHON_PATH: z.string().optional(),
  OCR_SCRIPT_PATH: z.string().optional(),
  OCR_TIMEOUT_MS: z.string().optional(),
  OCR_MIN_SCORE: z.string().optional(),
  PADDLEOCR_ENABLED: z.string().default("false"),
  PADDLEOCR_PYTHON_PATH: z.string().optional(),
  PADDLEOCR_SCRIPT_PATH: z.string().default("scripts/rapidocr-card-ocr.py"),
  PADDLEOCR_TIMEOUT_MS: z.string().default("30000"),
  PADDLEOCR_MIN_SCORE: z.string().default("0.5"),
  ALIYUN_SMS_ACCESS_KEY_ID: z.string().optional(),
  ALIYUN_SMS_ACCESS_KEY_SECRET: z.string().optional(),
  ALIYUN_SMS_SIGN_NAME: z.string().optional(),
  ALIYUN_SMS_TEMPLATE_CODE: z.string().optional(),
  ALIYUN_SMS_TEMPLATE_PARAM_NAME: z.string().default("code"),
  ALIYUN_SMS_ENDPOINT: z.string().default("dysmsapi.aliyuncs.com"),
  ALIYUN_SMS_REGION_ID: z.string().default("cn-hangzhou"),
  VERIFICATION_CODE_TTL_MINUTES: z.string().default("5"),
  VERIFICATION_CODE_SEND_COOLDOWN_SECONDS: z.string().default("60"),
  VERIFICATION_CODE_MAX_SENDS_PER_MINUTE: z.string().default("2"),
  VERIFICATION_CODE_MAX_SENDS_PER_HOUR: z.string().default("5"),
  VERIFICATION_CODE_MAX_SENDS_PER_DAY: z.string().default("10"),
  VERIFICATION_CODE_MAX_IP_SENDS_PER_HOUR: z.string().default("30"),
  VERIFICATION_CODE_MAX_IP_SENDS_PER_DAY: z.string().default("100"),
  VERIFICATION_CODE_MAX_VERIFY_ATTEMPTS: z.string().default("5"),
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
  get APP_BASE_URL() {
    return readLocalRuntimeEnv("APP_BASE_URL") ?? parsed.APP_BASE_URL
  },
  get STORAGE_PROVIDER() {
    return (
      (readLocalRuntimeEnv("STORAGE_PROVIDER") as
        | "local"
        | "qiniu"
        | "s3"
        | null) ?? parsed.STORAGE_PROVIDER
    )
  },
  get STORAGE_BUCKET() {
    return readLocalRuntimeEnv("STORAGE_BUCKET") ?? parsed.STORAGE_BUCKET
  },
  get STORAGE_REGION() {
    return readLocalRuntimeEnv("STORAGE_REGION") ?? parsed.STORAGE_REGION
  },
  get STORAGE_ACCESS_KEY_ID() {
    return (
      readLocalRuntimeEnv("STORAGE_ACCESS_KEY_ID") ??
      parsed.STORAGE_ACCESS_KEY_ID
    )
  },
  get STORAGE_SECRET_ACCESS_KEY() {
    return (
      readLocalRuntimeEnv("STORAGE_SECRET_ACCESS_KEY") ??
      parsed.STORAGE_SECRET_ACCESS_KEY
    )
  },
  get STORAGE_PUBLIC_BASE_URL() {
    return (
      readLocalRuntimeEnv("STORAGE_PUBLIC_BASE_URL") ??
      parsed.STORAGE_PUBLIC_BASE_URL
    )
  },
  wxPrivateKeyPem: readPemValue(parsed.WX_PRIVATE_KEY, parsed.WX_PRIVATE_KEY_PATH),
  wxPlatformCertPem: readPemValue(
    parsed.WX_PLATFORM_CERT,
    parsed.WX_PLATFORM_CERT_PATH,
  ),
  wxForceMode: parsed.WX_FORCE_MODE || "auto",
  wxNotifyUrl:
    parsed.WX_NOTIFY_URL || `${parsed.APP_BASE_URL}/api/payments/wechat/notify`,
  verificationCodeTtlMinutes: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_TTL_MINUTES, 10) || 5,
  ),
  verificationCodeCooldownSeconds: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_SEND_COOLDOWN_SECONDS, 10) || 60,
  ),
  verificationCodeMaxSendsPerMinute: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_SENDS_PER_MINUTE, 10) || 2,
  ),
  verificationCodeMaxSendsPerHour: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_SENDS_PER_HOUR, 10) || 5,
  ),
  verificationCodeMaxSendsPerDay: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_SENDS_PER_DAY, 10) || 10,
  ),
  verificationCodeMaxIpSendsPerHour: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_IP_SENDS_PER_HOUR, 10) || 30,
  ),
  verificationCodeMaxIpSendsPerDay: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_IP_SENDS_PER_DAY, 10) || 100,
  ),
  verificationCodeMaxVerifyAttempts: Math.max(
    1,
    Number.parseInt(parsed.VERIFICATION_CODE_MAX_VERIFY_ATTEMPTS, 10) || 5,
  ),
} as const

export function isQiniuStorageConfigured() {
  return Boolean(
    env.STORAGE_PROVIDER === "qiniu" &&
      env.STORAGE_BUCKET &&
      env.STORAGE_ACCESS_KEY_ID &&
      env.STORAGE_SECRET_ACCESS_KEY &&
      env.STORAGE_PUBLIC_BASE_URL,
  )
}

export function isWechatV2Configured() {
  return Boolean(env.WX_APP_ID && env.WX_MCH_ID && env.WX_MCH_KEY)
}

export function isWechatV3Configured() {
  return Boolean(
    env.WX_APP_ID &&
      env.WX_MCH_ID &&
      env.WX_API_V3_KEY &&
      env.WX_SERIAL_NO &&
      env.wxPrivateKeyPem &&
      env.wxPlatformCertPem,
  )
}

export function isWechatPaymentConfigured() {
  if (env.wxForceMode === "v2") {
    return isWechatV2Configured()
  }

  if (env.wxForceMode === "v3") {
    return isWechatV3Configured()
  }

  return isWechatV2Configured() || isWechatV3Configured()
}

export function isAliyunSmsConfigured() {
  return Boolean(
    env.ALIYUN_SMS_ACCESS_KEY_ID &&
      env.ALIYUN_SMS_ACCESS_KEY_SECRET &&
      env.ALIYUN_SMS_SIGN_NAME &&
      env.ALIYUN_SMS_TEMPLATE_CODE,
  )
}

export function getWechatMode() {
  if (env.wxForceMode === "v3") {
    return isWechatV3Configured() ? "v3" : "none"
  }

  if (env.wxForceMode === "v2") {
    return isWechatV2Configured() ? "v2" : "none"
  }

  if (isWechatV3Configured()) return "v3"
  if (isWechatV2Configured()) return "v2"
  return "none"
}

export function getWechatConfigSummary() {
  return {
    forceMode: env.wxForceMode,
    resolvedMode: getWechatMode(),
    hasV2Config: isWechatV2Configured(),
    hasV3Config: isWechatV3Configured(),
    notifyUrl: env.wxNotifyUrl,
  }
}
