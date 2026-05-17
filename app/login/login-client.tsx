"use client"

import { Suspense, useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"

import { BrandLockup } from "@/components/brand"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ApiError, apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import {
  GENERATION_COST_CREDITS,
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
  REGISTER_GIFT_CREDITS,
} from "@/lib/pricing"

type LoginCaptcha = {
  question: string
  token: string
}

type AuthMode = "login" | "register" | "reset"
type VerificationCodePurpose = "register" | "reset_password"

const LOGIN_MASCOT_IMAGE = "/ip-concepts/ip-login-welcome-peek.jpg"

function readLoginCaptcha(data: unknown): LoginCaptcha | null {
  if (!data || typeof data !== "object") return null

  const payload = data as {
    captchaRequired?: unknown
    captcha?: {
      question?: unknown
      token?: unknown
    }
  }

  if (
    payload.captchaRequired !== true ||
    typeof payload.captcha?.question !== "string" ||
    typeof payload.captcha.token !== "string"
  ) {
    return null
  }

  return {
    question: payload.captcha.question,
    token: payload.captcha.token,
  }
}

function normalizeNextPath(value: string | null) {
  const fallback = "/dashboard"
  const candidate = value?.trim()

  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) {
    return fallback
  }

  try {
    const parsed = new URL(candidate, "https://app.local")
    if (parsed.origin !== "https://app.local" || parsed.pathname === "/login") {
      return fallback
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

function readRetryAfterSeconds(error: unknown) {
  if (!(error instanceof ApiError)) return null
  if (!error.data || typeof error.data !== "object") return null

  const retryAfterSeconds = (error.data as { retryAfterSeconds?: unknown })
    .retryAfterSeconds
  return typeof retryAfterSeconds === "number" ? retryAfterSeconds : null
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { login, register, ready, user } = useAuth()

  const [mode, setMode] = useState<AuthMode>("login")
  const [loginAccount, setLoginAccount] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [verificationCode, setVerificationCode] = useState("")
  const [resetPhone, setResetPhone] = useState("")
  const [resetVerificationCode, setResetVerificationCode] = useState("")
  const [resetPassword, setResetPassword] = useState("")
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("")
  const [inviteCode, setInviteCode] = useState("")
  const [inviteCodeInitialized, setInviteCodeInitialized] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sendingCodePurpose, setSendingCodePurpose] =
    useState<VerificationCodePurpose | null>(null)
  const [registerCodeCountdown, setRegisterCodeCountdown] = useState(0)
  const [resetCodeCountdown, setResetCodeCountdown] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loginCaptcha, setLoginCaptcha] = useState<LoginCaptcha | null>(null)
  const [captchaAnswer, setCaptchaAnswer] = useState("")

  const next = normalizeNextPath(searchParams.get("next"))
  const isLayerDemoLogin = next === "/layer-demo" || next.startsWith("/layer-demo?")
  const modeTitle =
    mode === "login"
      ? isLayerDemoLogin
        ? "登录后生成互动英语图解书"
        : "登录账户"
      : mode === "register"
        ? "创建账户"
        : "重置密码"
  const modeDescription =
    mode === "login"
      ? isLayerDemoLogin
        ? `登录后生成自己的互动图解书，图片 ${LAYER_DEMO_IMAGE_COST_CREDITS} credits / 张，视频 ${LAYER_DEMO_VIDEO_COST_CREDITS} credits / 条。`
        : "欢迎回来，继续生成你的教学词卡"
      : mode === "register"
        ? isLayerDemoLogin
          ? `注册即赠送 ${REGISTER_GIFT_CREDITS} credits，可先生成 ${Math.floor(
              REGISTER_GIFT_CREDITS / LAYER_DEMO_IMAGE_COST_CREDITS,
            )} 张图片。`
          : `注册即赠送 ${REGISTER_GIFT_CREDITS} credits，可先体验 ${Math.floor(
              REGISTER_GIFT_CREDITS / GENERATION_COST_CREDITS,
            )} 次生成`
        : "输入绑定手机号，完成验证后设置新密码"
  const mascotText =
    mode === "login"
      ? isLayerDemoLogin
        ? "欢迎回来，继续生成你的互动图解书"
        : "欢迎回来，继续生成你的教学词卡"
      : mode === "register"
        ? isLayerDemoLogin
          ? "注册后先生成 1 张图解书图片"
          : "注册后先体验几次生成"
        : "用手机号验证后设置新密码"
  const footerText = isLayerDemoLogin
    ? `首次使用请先注册，注册即赠送 ${REGISTER_GIFT_CREDITS} credits，可先生成 1 张图片`
    : `首次使用请先注册，注册即赠送 ${REGISTER_GIFT_CREDITS} credits`

  useEffect(() => {
    if (ready && user) {
      router.replace(next)
    }
  }, [next, ready, router, user])

  useEffect(() => {
    if (inviteCodeInitialized) return

    const modeParam = searchParams.get("mode")
    const inviteParam =
      searchParams.get("invite") ||
      searchParams.get("inviter") ||
      searchParams.get("ref")

    if (modeParam === "register" || inviteParam) {
      setMode("register")
    }
    if (inviteParam?.trim()) {
      setInviteCode(inviteParam.trim().toUpperCase())
    }

    setInviteCodeInitialized(true)
  }, [searchParams, inviteCodeInitialized])

  useEffect(() => {
    if (registerCodeCountdown <= 0) return

    const timer = window.setTimeout(() => {
      setRegisterCodeCountdown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [registerCodeCountdown])

  useEffect(() => {
    if (resetCodeCountdown <= 0) return

    const timer = window.setTimeout(() => {
      setResetCodeCountdown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [resetCodeCountdown])

  useEffect(() => {
    if (mode !== "login") {
      setLoginCaptcha(null)
      setCaptchaAnswer("")
    }
  }, [mode])

  async function sendVerificationCode(purpose: VerificationCodePurpose) {
    setError(null)
    setNotice(null)

    const targetPhone = purpose === "reset_password" ? resetPhone : phone
    if (!targetPhone.trim()) {
      setError("请填写手机号")
      return
    }

    setSendingCodePurpose(purpose)
    try {
      const data = await apiFetch<{
        cooldownSeconds: number
        expiresInSeconds: number
      }>("/api/auth/verification-code", {
        method: "POST",
        body: JSON.stringify({
          phone: targetPhone.trim(),
          purpose,
        }),
      })

      const countdown = data.cooldownSeconds || 60
      if (purpose === "reset_password") {
        setResetCodeCountdown(countdown)
        setNotice("如果账号存在，验证码已发送")
      } else {
        setRegisterCodeCountdown(countdown)
        setNotice("验证码已发送")
      }
    } catch (err) {
      const retryAfterSeconds = readRetryAfterSeconds(err)
      if (retryAfterSeconds) {
        if (purpose === "reset_password") {
          setResetCodeCountdown(retryAfterSeconds)
        } else {
          setRegisterCodeCountdown(retryAfterSeconds)
        }
      }
      setError(err instanceof Error ? err.message : "验证码发送失败")
    } finally {
      setSendingCodePurpose(null)
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    const trimmedLoginAccount = loginAccount.trim()
    const trimmedEmail = email.trim()
    const trimmedResetPhone = resetPhone.trim()
    if (mode === "login" && (!trimmedLoginAccount || !password)) {
      setError("请填写邮箱或手机号和密码")
      return
    }
    if (mode === "register" && (!trimmedEmail || !password)) {
      setError("请填写邮箱和密码")
      return
    }
    if (mode === "register" && (!phone.trim() || !verificationCode.trim())) {
      setError("请填写手机号和验证码")
      return
    }
    if (
      mode === "reset" &&
      (!trimmedResetPhone ||
        !resetVerificationCode.trim() ||
        !resetPassword ||
        !resetPasswordConfirm)
    ) {
      setError("请填写手机号、验证码和新密码")
      return
    }
    if (mode === "reset" && resetPassword !== resetPasswordConfirm) {
      setError("两次输入的新密码不一致")
      return
    }
    if (mode === "login" && loginCaptcha && !captchaAnswer.trim()) {
      setError("请填写验证码")
      return
    }
    setLoading(true)
    try {
      if (mode === "login") {
        await login(
          trimmedLoginAccount,
          password,
          loginCaptcha
            ? {
                token: loginCaptcha.token,
                answer: captchaAnswer.trim(),
              }
            : undefined,
        )
        setLoginCaptcha(null)
        setCaptchaAnswer("")
      } else if (mode === "register") {
        await register({
          email: trimmedEmail,
          phone: phone.trim(),
          password,
          verificationCode: verificationCode.trim(),
          name: name.trim() || undefined,
          inviteCode: inviteCode.trim() || undefined,
        })
      } else {
        await apiFetch<{ reset: boolean }>("/api/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({
            phone: trimmedResetPhone,
            verificationCode: resetVerificationCode.trim(),
            newPassword: resetPassword,
          }),
        })
        setMode("login")
        setLoginAccount(trimmedResetPhone)
        setPassword("")
        setResetVerificationCode("")
        setResetPassword("")
        setResetPasswordConfirm("")
        setResetCodeCountdown(0)
        setNotice("密码已重置，请重新登录")
        return
      }
      router.replace(next)
    } catch (err) {
      if (mode === "login" && err instanceof ApiError) {
        const captcha = readLoginCaptcha(err.data)
        if (captcha) {
          setLoginCaptcha(captcha)
          setCaptchaAnswer("")
        } else if (err.status === 429) {
          setLoginCaptcha(null)
          setCaptchaAnswer("")
        }
      }

      setError(err instanceof Error ? err.message : "操作失败")
    } finally {
      setLoading(false)
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError(null)
    setNotice(null)
  }

  function openResetMode() {
    const candidatePhone = loginAccount.trim()
    if (candidatePhone && !candidatePhone.includes("@")) {
      setResetPhone(candidatePhone)
    }
    switchMode("reset")
  }

  if (!ready || user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </main>
    )
  }

  const tabsMode = mode === "reset" ? "login" : mode
  const verificationPurpose: VerificationCodePurpose =
    mode === "reset" ? "reset_password" : "register"
  const activeCodeCountdown =
    mode === "reset" ? resetCodeCountdown : registerCodeCountdown
  const activeSendingCode = sendingCodePurpose === verificationPurpose

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.14),transparent_32%),radial-gradient(circle_at_bottom_left,rgba(15,118,110,0.12),transparent_28%)]" />
      <Link
        href="/"
        className="relative mb-4 rounded-[1.75rem] border border-border/80 bg-card/90 px-4 py-3 shadow-[0_18px_45px_-30px_rgba(44,33,25,0.9)] transition-transform duration-200 hover:-translate-y-0.5 md:mb-8"
      >
        <BrandLockup
          caption="Word Card Studio"
          markClassName="h-12 w-12"
          titleClassName="text-2xl"
          captionClassName="text-[10px] sm:text-[11px]"
        />
      </Link>

      <div className="pointer-events-none relative mb-5 h-[108px] w-[108px] overflow-hidden rounded-[2rem] border border-[#eadcc7] bg-[#fffdf7] p-1.5 shadow-[0_22px_52px_-36px_rgba(44,33,25,0.82)] md:hidden">
        <Image
          src={LOGIN_MASCOT_IMAGE}
          alt=""
          fill
          sizes="108px"
          className="object-cover"
          priority
        />
      </div>

      <div className="relative w-full max-w-sm">
        <div
          className="pointer-events-none absolute -right-24 top-6 z-0 hidden w-36 rounded-[2rem] border border-[#eadcc7] bg-[#fffdf7] p-2 shadow-[0_28px_70px_-44px_rgba(44,33,25,0.9)] md:block lg:-right-32 lg:w-44"
          aria-hidden="true"
        >
          <div className="relative aspect-square overflow-hidden rounded-[1.5rem]">
            <Image
              src={LOGIN_MASCOT_IMAGE}
              alt=""
              fill
              sizes="176px"
              className="object-cover"
              priority
            />
          </div>
          <div className="mt-2 rounded-2xl bg-[#fff7e8] px-3 py-2 text-xs font-medium text-[#7c5f3c]">
            {mascotText}
          </div>
        </div>

      <div className="relative z-10 overflow-hidden rounded-[2rem] border border-border/80 bg-card p-6 shadow-[0_24px_70px_-36px_rgba(44,33,25,0.9)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[linear-gradient(180deg,rgba(249,115,22,0.12),transparent)]" />
        <h1 className="font-serif text-2xl font-semibold tracking-tight">
          {modeTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {modeDescription}
        </p>

        <Tabs
          value={tabsMode}
          onValueChange={(v) => switchMode(v as "login" | "register")}
          className="mt-6"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">登录</TabsTrigger>
            <TabsTrigger value="register">注册</TabsTrigger>
          </TabsList>

          <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-4">
            <TabsContent value="register" className="m-0">
              <div className="flex flex-col gap-2">
                <Label htmlFor="name">昵称（选填）</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="张老师"
                  disabled={loading}
                />
              </div>
            </TabsContent>

            {mode === "register" || mode === "reset" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="phone">手机号</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={mode === "reset" ? resetPhone : phone}
                  onChange={(e) => {
                    if (mode === "reset") {
                      setResetPhone(e.target.value)
                    } else {
                      setPhone(e.target.value)
                    }
                  }}
                  placeholder="13800000000"
                  disabled={loading}
                  autoComplete="tel"
                  required={mode === "register" || mode === "reset"}
                />
              </div>
            ) : null}

            {mode !== "reset" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor={mode === "login" ? "account" : "email"}>
                  {mode === "login" ? "邮箱或手机号" : "邮箱"}
                </Label>
                <Input
                  id={mode === "login" ? "account" : "email"}
                  type={mode === "login" ? "text" : "email"}
                  value={mode === "login" ? loginAccount : email}
                  onChange={(e) => {
                    if (mode === "login") {
                      setLoginAccount(e.target.value)
                      setLoginCaptcha(null)
                      setCaptchaAnswer("")
                    } else {
                      setEmail(e.target.value)
                    }
                  }}
                  placeholder={
                    mode === "login" ? "邮箱或手机号" : "you@example.com"
                  }
                  disabled={loading}
                  autoComplete={mode === "login" ? "username" : "email"}
                  required
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="password">
                  {mode === "reset" ? "新密码" : "密码"}
                </Label>
                {mode === "login" ? (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    onClick={openResetMode}
                  >
                    忘记密码？
                  </button>
                ) : null}
              </div>
              <Input
                id="password"
                type="password"
                value={mode === "reset" ? resetPassword : password}
                onChange={(e) => {
                  if (mode === "reset") {
                    setResetPassword(e.target.value)
                  } else {
                    setPassword(e.target.value)
                  }
                }}
                placeholder="••••••••"
                disabled={loading}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
              />
            </div>

            {mode === "reset" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="reset-password-confirm">确认新密码</Label>
                <Input
                  id="reset-password-confirm"
                  type="password"
                  value={resetPasswordConfirm}
                  onChange={(e) => setResetPasswordConfirm(e.target.value)}
                  placeholder="再次输入新密码"
                  disabled={loading}
                  autoComplete="new-password"
                  required
                />
              </div>
            ) : null}

            {mode === "login" && loginCaptcha ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="login-captcha">验证码</Label>
                <div className="flex gap-2">
                  <div className="flex h-10 w-28 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-sm text-foreground">
                    {loginCaptcha.question}
                  </div>
                  <Input
                    id="login-captcha"
                    inputMode="numeric"
                    value={captchaAnswer}
                    onChange={(e) => setCaptchaAnswer(e.target.value)}
                    placeholder="答案"
                    disabled={loading}
                    autoComplete="off"
                    required={mode === "login" && Boolean(loginCaptcha)}
                  />
                </div>
              </div>
            ) : null}

            {mode === "register" || mode === "reset" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="verification-code">短信验证码</Label>
                <div className="flex gap-2">
                  <Input
                    id="verification-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={
                      mode === "reset"
                        ? resetVerificationCode
                        : verificationCode
                    }
                    onChange={(e) => {
                      if (mode === "reset") {
                        setResetVerificationCode(e.target.value)
                      } else {
                        setVerificationCode(e.target.value)
                      }
                    }}
                    placeholder="6位验证码"
                    disabled={loading}
                    autoComplete="one-time-code"
                    required={mode === "register" || mode === "reset"}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="w-32 shrink-0 px-3"
                    disabled={
                      loading ||
                      Boolean(sendingCodePurpose) ||
                      activeCodeCountdown > 0
                    }
                    onClick={() => sendVerificationCode(verificationPurpose)}
                  >
                    {activeSendingCode ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        发送中
                      </>
                    ) : activeCodeCountdown > 0 ? (
                      `${activeCodeCountdown}s`
                    ) : (
                      "获取验证码"
                    )}
                  </Button>
                </div>
              </div>
            ) : null}

            {mode === "register" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-code">邀请码（选填）</Label>
                <Input
                  id="invite-code"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="朋友分享的邀请码"
                  disabled={loading}
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">
                  如果朋友或老师分享了邀请链接，这里会自动填写。
                </p>
              </div>
            ) : null}

            {error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : null}
            {notice ? (
              <p className="text-sm text-muted-foreground">{notice}</p>
            ) : null}

            <Button type="submit" disabled={loading} className="mt-1">
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  处理中…
                </>
              ) : mode === "login" ? (
                "登录"
              ) : mode === "register" ? (
                "注册并登录"
              ) : (
                "重置密码"
              )}
            </Button>
          </form>
        </Tabs>

        {mode === "reset" ? (
          <p className="mt-6 text-center text-xs text-muted-foreground">
            想起密码？{" "}
            <button
              type="button"
              className="underline-offset-4 hover:text-foreground hover:underline"
              onClick={() => switchMode("login")}
            >
              返回登录
            </button>
          </p>
        ) : (
          <p className="mt-6 text-center text-xs text-muted-foreground">
            {footerText}
          </p>
        )}
      </div>
      </div>

      <Link
        href="/"
        className="mt-6 text-sm text-muted-foreground hover:text-foreground"
      >
        ← 返回首页
      </Link>
    </main>
  )
}

export function LoginClient() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
