import { z } from "zod"

import { getRequestIp } from "@/src/server/auth/request"
import { createSession } from "@/src/server/auth/session"
import { SESSION_TTL_DAYS } from "@/src/server/config/business"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import {
  AuthLockedError,
  assertAuthAllowed,
  clearAuthFailures,
  createAuthCaptcha,
  recordAuthFailure,
  verifyAuthCaptcha,
} from "@/src/server/services/auth-guard-service"
import {
  authenticateUser,
  getSafeUserProfile,
  normalizeLoginIdentifier,
} from "@/src/server/services/user-service"
import { grantDailyLoginGiftIfNeeded } from "@/src/server/services/daily-login-gift-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { fail, ok } from "@/src/server/utils/http"

const schema = z
  .object({
    account: z.string().optional(),
    email: z.string().optional(),
    password: z.string(),
    captchaToken: z.string().optional(),
    captchaAnswer: z.string().optional(),
  })
  .transform((body) => ({
    ...body,
    account: (body.account ?? body.email ?? "").trim(),
  }))
  .refine((body) => body.account.length > 0, {
    message: "请填写邮箱或手机号",
    path: ["account"],
  })

const INVALID_CREDENTIALS_MESSAGE = "账号或密码不正确"

function lockedResponse(retryAfterSeconds: number) {
  return fail("错误次数过多，请 10 分钟后再试", 429, {
    retryAfterSeconds,
  })
}

function captchaRequiredResponse(
  message: string,
  input: {
    scope: "user_login"
    identifier: string
    clientIp?: string | null
  },
) {
  return fail(message, 401, {
    captchaRequired: true,
    captcha: createAuthCaptcha(input),
  })
}

export async function POST(request: Request) {
  try {
    if (isOpenSourceSingleUserMode()) {
      return fail(
        isLocalAppConfigured()
          ? "本地开源模式不需要登录，请直接使用"
          : "请先完成首次配置",
        403,
      )
    }

    const body = schema.parse(await request.json())
    const clientIp = getRequestIp(request)
    const identifier = normalizeLoginIdentifier(body.account)
    const guardInput = {
      scope: "user_login" as const,
      identifier,
      clientIp,
    }

    const guardState = await assertAuthAllowed(guardInput)
    if (
      guardState.captchaRequired &&
      !verifyAuthCaptcha({
        ...guardInput,
        token: body.captchaToken,
        answer: body.captchaAnswer,
      })
    ) {
      const nextState = await recordAuthFailure({
        ...guardInput,
        reason: "captcha",
      })

      if (nextState.locked) {
        return lockedResponse(nextState.retryAfterSeconds)
      }

      return captchaRequiredResponse("验证码不正确", guardInput)
    }

    let user: Awaited<ReturnType<typeof authenticateUser>>
    try {
      user = await authenticateUser({
        account: body.account,
        password: body.password,
      })
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === INVALID_CREDENTIALS_MESSAGE
      ) {
        const nextState = await recordAuthFailure({
          ...guardInput,
          reason: "password",
        })

        if (nextState.locked) {
          return lockedResponse(nextState.retryAfterSeconds)
        }

        if (nextState.captchaRequired) {
          return captchaRequiredResponse(INVALID_CREDENTIALS_MESSAGE, guardInput)
        }

        return fail(INVALID_CREDENTIALS_MESSAGE, 401)
      }

      throw error
    }

    await clearAuthFailures(guardInput)
    const dailyGift = await grantDailyLoginGiftIfNeeded(user.id)

    await createSession(user.id, {
      ip: clientIp,
      userAgent: request.headers.get("user-agent"),
      ttlDays: SESSION_TTL_DAYS,
    })

    const profile = await getSafeUserProfile(user.id)
    return ok({
      user: profile,
      dailyGift,
    })
  } catch (error) {
    if (error instanceof AuthLockedError) {
      return lockedResponse(error.retryAfterSeconds)
    }

    return errorToResponse(error)
  }
}
