"use client"

import { FormEvent, useState } from "react"
import { KeyRound, Loader2, ShieldCheck } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type SuperadminLoginProps = {
  error: string | null
  onSubmit: (password: string) => Promise<boolean>
}

export function SuperadminLogin({ error, onSubmit }: SuperadminLoginProps) {
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    try {
      const success = await onSubmit(password)
      if (success) {
        setPassword("")
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-[8px] border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-[8px] border border-teal-200 bg-teal-50 text-teal-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-normal">
                Superadmin
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                输入 32 位口令进入总后台。
              </p>
            </div>
          </div>

          {error ? (
            <Alert variant="destructive" className="mt-5">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="superadmin-password">
                超级管理员口令
              </label>
              <Input
                id="superadmin-password"
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="32 位口令"
                type="password"
              />
            </div>

            <Button
              className="w-full"
              disabled={submitting || password.trim().length !== 32}
              type="submit"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              登录
            </Button>
          </form>
        </div>
      </div>
    </main>
  )
}
