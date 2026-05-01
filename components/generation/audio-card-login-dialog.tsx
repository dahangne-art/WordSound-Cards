"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"

type LoginCaptcha = {
  question: string
  token: string
}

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

export function AudioCardLoginDialog({
  open,
  nextPath,
  inviteCode,
  onOpenChange,
  onLoginSuccess,
}: {
  open: boolean
  nextPath: string
  inviteCode?: string | null
  onOpenChange: (open: boolean) => void
  onLoginSuccess: () => void
}) {
  const { login } = useAuth()
  const [account, setAccount] = useState("")
  const [password, setPassword] = useState("")
  const [captcha, setCaptcha] = useState<LoginCaptcha | null>(null)
  const [captchaAnswer, setCaptchaAnswer] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
  }, [open])

  const registerParams = new URLSearchParams({
    mode: "register",
    next: nextPath,
  })
  const normalizedInviteCode = inviteCode?.trim()
  if (normalizedInviteCode) {
    registerParams.set("invite", normalizedInviteCode)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    const trimmedAccount = account.trim()
    if (!trimmedAccount || !password) {
      setError("请填写邮箱或手机号和密码")
      return
    }
    if (captcha && !captchaAnswer.trim()) {
      setError("请填写验证码")
      return
    }

    setSubmitting(true)
    try {
      await login(
        trimmedAccount,
        password,
        captcha
          ? {
              token: captcha.token,
              answer: captchaAnswer.trim(),
            }
          : undefined,
      )
      setCaptcha(null)
      setCaptchaAnswer("")
      setPassword("")
      onOpenChange(false)
      onLoginSuccess()
    } catch (err) {
      if (err instanceof ApiError) {
        const nextCaptcha = readLoginCaptcha(err.data)
        if (nextCaptcha) {
          setCaptcha(nextCaptcha)
          setCaptchaAnswer("")
        } else if (err.status === 429) {
          setCaptcha(null)
          setCaptchaAnswer("")
        }
      }
      setError(err instanceof Error ? err.message : "登录失败")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>登录后继续使用</DialogTitle>
          <DialogDescription>
            登录后可以继续使用词卡、保存邀请关系，并创建自己的音频词卡。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="audio-card-login-account">邮箱或手机号</Label>
            <Input
              id="audio-card-login-account"
              value={account}
              onChange={(event) => {
                setAccount(event.target.value)
                setCaptcha(null)
                setCaptchaAnswer("")
              }}
              disabled={submitting}
              autoComplete="username"
              placeholder="邮箱或手机号"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="audio-card-login-password">密码</Label>
            <Input
              id="audio-card-login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={submitting}
              autoComplete="current-password"
              placeholder="请输入密码"
            />
          </div>

          {captcha ? (
            <div className="space-y-2">
              <Label htmlFor="audio-card-login-captcha">验证码</Label>
              <div className="flex gap-2">
                <div className="flex h-9 w-24 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-sm text-foreground">
                  {captcha.question}
                </div>
                <Input
                  id="audio-card-login-captcha"
                  inputMode="numeric"
                  value={captchaAnswer}
                  onChange={(event) => setCaptchaAnswer(event.target.value)}
                  disabled={submitting}
                  autoComplete="off"
                  placeholder="答案"
                />
              </div>
            </div>
          ) : null}

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                登录中
              </>
            ) : (
              "登录"
            )}
          </Button>
        </form>

        <div className="text-center text-xs text-muted-foreground">
          还没有账号？{" "}
          <Link
            href={`/login?${registerParams.toString()}`}
            className="font-medium text-foreground underline underline-offset-2"
          >
            去注册
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  )
}
