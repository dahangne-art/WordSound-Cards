import { z } from "zod"

import {
  getLocalSetupStatus,
  isOpenSourceSingleUserMode,
  saveLocalAppSettings,
} from "@/src/server/config/local-app-settings"
import {
  LOCAL_DEFAULT_TEXT_BASE_URL,
  LOCAL_DEFAULT_TEXT_MODEL,
} from "@/src/server/config/local-setup-defaults"
import { verifySetupTestToken } from "@/src/server/config/setup-test-token"
import { fail, ok } from "@/src/server/utils/http"

const storageSchema = z
  .object({
    provider: z.literal("local").optional().default("local"),
    bucket: z.string().trim().optional(),
    region: z.string().trim().optional(),
    accessKeyId: z.string().trim().optional(),
    secretAccessKey: z.string().trim().optional(),
    publicBaseUrl: z.string().trim().optional(),
  })
  .optional()

const setupSchema = z.object({
  ai: z.object({
    baseUrl: z.string().trim().min(1, "请填写模型接口 URL"),
    apiKey: z.string().trim().min(1, "请填写 API Key"),
    imageModel: z.string().trim().min(1).default("gpt-image-2"),
    textBaseUrl: z.string().trim().optional(),
    textApiKey: z.string().trim().optional(),
    textModel: z.string().trim().optional(),
  }),
  app: z
    .object({
      publicBaseUrl: z.string().trim().optional(),
    })
    .optional(),
  storage: storageSchema,
  testToken: z.string().trim().optional(),
})

export async function GET() {
  if (!isOpenSourceSingleUserMode()) {
    return fail("当前部署未开启本地开源模式", 404)
  }

  return ok(getLocalSetupStatus(), {
    headers: { "Cache-Control": "no-store" },
  })
}

export async function POST(request: Request) {
  try {
    if (!isOpenSourceSingleUserMode()) {
      return fail("当前部署未开启本地开源模式", 404)
    }

    const body = setupSchema.parse(await request.json())
    const imageBaseUrl = body.ai.baseUrl.replace(/\/+$/, "")
    const imageModel = body.ai.imageModel || "gpt-image-2"
    const textApiKey = body.ai.textApiKey?.trim() || ""

    const testPassed =
      process.env.PORTABLE_SMOKE_TEST === "1" ||
      verifySetupTestToken(body.testToken, {
        imageBaseUrl,
        imageApiKey: body.ai.apiKey,
        imageModel,
        textBaseUrl: LOCAL_DEFAULT_TEXT_BASE_URL,
        textApiKey,
        textModel: LOCAL_DEFAULT_TEXT_MODEL,
      })

    if (!testPassed) {
      return fail("请先点击“测试配置”，测试通过后再保存", 400)
    }

    const settings = saveLocalAppSettings({
      ai: {
        baseUrl: imageBaseUrl,
        apiKey: body.ai.apiKey,
        imageModel,
        textBaseUrl: LOCAL_DEFAULT_TEXT_BASE_URL,
        textApiKey,
        textModel: LOCAL_DEFAULT_TEXT_MODEL,
      },
      app: {
        publicBaseUrl: body.app?.publicBaseUrl?.replace(/\/+$/, "") || undefined,
      },
      storage: { provider: "local" },
    })

    return ok({
      configured: true,
      settings: {
        ai: {
          baseUrl: settings.ai.baseUrl,
          imageModel: settings.ai.imageModel,
          hasApiKey: true,
          textBaseUrl: settings.ai.textBaseUrl,
          textModel: settings.ai.textModel,
          hasTextApiKey: Boolean(settings.ai.textApiKey),
        },
        storage: {
          provider: settings.storage?.provider ?? "local",
        },
        updatedAt: settings.updatedAt ?? null,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail(error.issues[0]?.message ?? "配置不完整", 400)
    }

    console.error("[setup] save failed:", error)
    return fail("配置保存失败", 500)
  }
}
