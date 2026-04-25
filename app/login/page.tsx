"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"

import { BrandLockup } from "@/components/brand"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import {
  GENERATION_COST_CREDITS,
  REGISTER_GIFT_CREDITS,
} from "@/lib/pricing"

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { login, register } = useAuth()

  const [mode, setMode] = useState<"login" | "register">("login")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [verificationCode, setVerificationCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const [codeCountdown, setCodeCountdown] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const next = searchParams.get("next") || "/dashboard"

  useEffect(() => {
    if (codeCountdown <= 0) return

    const timer = window.setTimeout(() => {
      setCodeCountdown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [codeCountdown])

  async function sendVerificationCode() {
    setError(null)
    setNotice(null)

    if (!phone.trim()) {
      setError("请填写手机号")
      return
    }

    setSendingCode(true)
    try {
      const data = await apiFetch<{
        cooldownSeconds: number
        expiresInSeconds: number
      }>("/api/auth/verification-code", {
        method: "POST",
        body: JSON.stringify({
          phone: phone.trim(),
          purpose: "register",
        }),
      })

      setCodeCountdown(data.cooldownSeconds || 60)
      setNotice("验证码已发送")
    } catch (err) {
      setError(err instanceof Error ? err.message : "验证码发送失败")
    } finally {
      setSendingCode(false)
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || !password) {
      setError("请填写邮箱和密码")
      return
    }
    if (mode === "register" && (!phone.trim() || !verificationCode.trim())) {
      setError("请填写手机号和验证码")
      return
    }
    setLoading(true)
    try {
      if (mode === "login") {
        await login(email.trim(), password)
      } else {
        await register({
          email: email.trim(),
          phone: phone.trim(),
          password,
          verificationCode: verificationCode.trim(),
          name: name.trim() || undefined,
        })
      }
      router.push(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.14),transparent_32%),radial-gradient(circle_at_bottom_left,rgba(15,118,110,0.12),transparent_28%)]" />
      <Link
        href="/"
        className="relative mb-8 rounded-[1.75rem] border border-border/80 bg-card/90 px-4 py-3 shadow-[0_18px_45px_-30px_rgba(44,33,25,0.9)] transition-transform duration-200 hover:-translate-y-0.5"
      >
        <BrandLockup
          caption="Word Card Studio"
          markClassName="h-12 w-12"
          titleClassName="text-2xl"
          captionClassName="text-[10px] sm:text-[11px]"
        />
      </Link>

      <div className="relative w-full max-w-sm overflow-hidden rounded-[2rem] border border-border/80 bg-card p-6 shadow-[0_24px_70px_-36px_rgba(44,33,25,0.9)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[linear-gradient(180deg,rgba(249,115,22,0.12),transparent)]" />
        <h1 className="font-serif text-2xl font-semibold tracking-tight">
          {mode === "login" ? "登录账户" : "创建账户"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "login"
            ? "登录后开始生成教学插画"
            : `注册即赠送 ${REGISTER_GIFT_CREDITS} credits，可先体验 ${Math.floor(
                REGISTER_GIFT_CREDITS / GENERATION_COST_CREDITS,
              )} 次生成`}
        </p>

        <Tabs
          value={mode}
          onValueChange={(v) => setMode(v as "login" | "register")}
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

            {mode === "register" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="phone">手机号</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="13800000000"
                  disabled={loading}
                  autoComplete="tel"
                  required={mode === "register"}
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email">邮箱</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={loading}
                autoComplete="email"
                required
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="password">密码</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={loading}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
              />
            </div>

            {mode === "register" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="verification-code">短信验证码</Label>
                <div className="flex gap-2">
                  <Input
                    id="verification-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="6位验证码"
                    disabled={loading}
                    autoComplete="one-time-code"
                    required={mode === "register"}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="w-32 shrink-0 px-3"
                    disabled={loading || sendingCode || codeCountdown > 0}
                    onClick={sendVerificationCode}
                  >
                    {sendingCode ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        发送中
                      </>
                    ) : codeCountdown > 0 ? (
                      `${codeCountdown}s`
                    ) : (
                      "获取验证码"
                    )}
                  </Button>
                </div>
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
              ) : (
                "注册并登录"
              )}
            </Button>
          </form>
        </Tabs>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          首次使用请先注册，注册即赠送 {REGISTER_GIFT_CREDITS} credits
        </p>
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

export default function LoginPage() {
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
