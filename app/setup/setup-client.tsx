"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShoppingCart,
  Settings2,
} from "lucide-react"

import { BrandLockup } from "@/components/brand"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, apiFetch } from "@/lib/api-client"

type SetupStatus = {
  localMode: boolean
  configured: boolean
  settings?: {
    ai?: {
      baseUrl?: string
      imageModel?: string
      textBaseUrl?: string
      textModel?: string | null
      hasApiKey?: boolean
      hasTextApiKey?: boolean
    }
    app?: {
      publicBaseUrl?: string
    } | null
    storage?: {
      provider?: "local"
      publicBaseUrl?: string | null
    }
  } | null
}

type TestResponse = {
  testToken: string
  checked: {
    imageBaseUrl: string
    imageModel: string
    textBaseUrl: string
    textModel: string
  }
}

const RECOMMENDED_GATEWAY_SITE = "https://aifast.best/"
const DEFAULT_IMAGE_BASE_URL = "https://aifast.best/v1"
const DEFAULT_IMAGE_MODEL = "gpt-image-2"
const IMAGE_PRICE_HINT = "低至 1 毛一张图，具体以中转站实际扣费为准"
const DEEPSEEK_KEYS_URL = "https://platform.deepseek.com/api_keys"
const DEFAULT_TEXT_BASE_URL = "https://api.deepseek.com/v1"
const DEFAULT_TEXT_MODEL = "deepseek-v4-flash"

export function SetupClient() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [configured, setConfigured] = useState(false)
  const [baseUrl, setBaseUrl] = useState(DEFAULT_IMAGE_BASE_URL)
  const [apiKey, setApiKey] = useState("")
  const [textApiKey, setTextApiKey] = useState("")
  const [publicBaseUrl, setPublicBaseUrl] = useState("")
  const [testToken, setTestToken] = useState("")

  const canSave = Boolean(testToken) && !saving && !testing
  const fingerprint = useMemo(
    () =>
      JSON.stringify({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        textApiKey: textApiKey.trim(),
      }),
    [apiKey, baseUrl, textApiKey],
  )

  useEffect(() => {
    setTestToken("")
    setSuccess(null)
  }, [fingerprint])

  useEffect(() => {
    let cancelled = false

    apiFetch<SetupStatus>("/api/setup", { cache: "no-store" })
      .then((status) => {
        if (cancelled) return
        setConfigured(status.configured)
        setBaseUrl(status.settings?.ai?.baseUrl || DEFAULT_IMAGE_BASE_URL)
        setPublicBaseUrl(
          status.settings?.app?.publicBaseUrl || window.location.origin,
        )
      })
      .catch((statusError) => {
        if (cancelled) return
        setError(
          statusError instanceof ApiError && statusError.status === 404
            ? "当前服务没有开启本地开源模式，请检查 OPEN_SOURCE_SINGLE_USER。"
            : statusError instanceof Error
              ? statusError.message
              : "配置状态读取失败",
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function testSettings() {
    setError(null)
    setSuccess(null)

    if (!baseUrl.trim() || !apiKey.trim() || !textApiKey.trim()) {
      setError("请先填写生图 API Key 和 DeepSeek API Key")
      return
    }

    setTesting(true)
    try {
      const response = await apiFetch<TestResponse>("/api/setup/test", {
        method: "POST",
        body: JSON.stringify({
          ai: {
            baseUrl: baseUrl.trim(),
            apiKey: apiKey.trim(),
            imageModel: DEFAULT_IMAGE_MODEL,
            textApiKey: textApiKey.trim(),
          },
        }),
      })
      setTestToken(response.testToken)
      setSuccess(
        `测试通过：${response.checked.imageModel} 和 ${response.checked.textModel} 都可以连接。`,
      )
    } catch (testError) {
      setTestToken("")
      setError(testError instanceof Error ? testError.message : "配置测试失败")
    } finally {
      setTesting(false)
    }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!testToken) {
      setError("请先点击“测试配置”，测试通过后再保存")
      return
    }

    setSaving(true)
    try {
      await apiFetch("/api/setup", {
        method: "POST",
        body: JSON.stringify({
          ai: {
            baseUrl: baseUrl.trim(),
            apiKey: apiKey.trim(),
            imageModel: DEFAULT_IMAGE_MODEL,
            textBaseUrl: DEFAULT_TEXT_BASE_URL,
            textApiKey: textApiKey.trim(),
            textModel: DEFAULT_TEXT_MODEL,
          },
          app: {
            publicBaseUrl: publicBaseUrl.trim() || undefined,
          },
          storage: {
            provider: "local",
          },
          testToken,
        }),
      })

      setConfigured(true)
      router.push("/")
      router.refresh()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "配置保存失败")
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#fbfaf7_0%,#f7fcff_58%,#f8fafc_100%)] px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <BrandLockup
            variant="mascot"
            markClassName="h-10 w-10"
            titleClassName="text-xl"
          />
          {configured ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              已配置
            </span>
          ) : null}
        </div>

        <Card className="rounded-[8px] border-[#d8ebf4] bg-white/92 shadow-[0_24px_80px_-58px_rgba(14,116,144,0.88)]">
          <CardHeader>
            <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#cdeaf6] bg-[#e8f8ff] text-[#0f5f82]">
              <Settings2 className="h-5 w-5" />
            </div>
            <CardTitle className="text-2xl">首次配置</CardTitle>
            <CardDescription>
              先购买生图 Key，再填写 DeepSeek Key。测试通过后即可本地使用。
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-56 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <form className="grid gap-5" onSubmit={saveSettings}>
                <div className="rounded-[8px] border border-[#b8e3f8] bg-[#f0fbff] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex gap-3">
                      <div className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-white text-[#0f7ca8] shadow-sm">
                        <ShoppingCart className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#0f3554]">
                          推荐生图中转站
                        </div>
                        <div className="mt-1 text-sm leading-6 text-[#36576b]">
                          这是目前使用过相对比较稳定的中转站，可以先体验。到这里注册、充值、生成 API Key，再复制到下面的“生图 API Key”输入框。
                        </div>
                        <div className="mt-1 text-xs font-semibold leading-5 text-[#0a8fd1]">
                          {IMAGE_PRICE_HINT}。
                        </div>
                      </div>
                    </div>
                    <Button
                      asChild
                      type="button"
                      className="h-10 shrink-0 rounded-[8px] bg-[#0ea5e9] px-4 text-sm font-semibold text-white hover:bg-[#0284c7]"
                    >
                      <a
                        href={RECOMMENDED_GATEWAY_SITE}
                        target="_blank"
                        rel="noreferrer"
                      >
                        去购买生图 Key
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                </div>

                {error ? (
                  <Alert variant="destructive">
                    <AlertTitle>配置还不能保存</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                ) : null}

                {success ? (
                  <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>配置测试通过</AlertTitle>
                    <AlertDescription>{success}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="grid gap-2">
                  <Label htmlFor="baseUrl">生图接口地址</Label>
                  <Input
                    id="baseUrl"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder={DEFAULT_IMAGE_BASE_URL}
                    autoComplete="off"
                  />
                  <p className="text-xs leading-5 text-muted-foreground">
                    默认填写推荐中转站接口地址。不要填写购买网站首页。
                  </p>
                </div>

                <div className="grid gap-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="apiKey">生图 API Key</Label>
                    <p className="text-xs font-semibold leading-5 text-[#0a8fd1]">
                      低至 1 毛一张图，具体以中转站实际扣费为准。
                    </p>
                  </div>
                  <Input
                    id="apiKey"
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="在推荐中转站生成的 Key"
                    autoComplete="off"
                  />
                </div>

                <div className="rounded-[8px] border border-[#d8ebf4] bg-[#f7fcff] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-sm font-semibold text-[#102a36]">
                        DeepSeek API Key
                      </div>
                      <div className="mt-1 text-xs leading-5 text-[#6d7680]">
                        只需要填写 DeepSeek API Key。
                      </div>
                    </div>
                    <Button
                      asChild
                      type="button"
                      variant="outline"
                      className="h-9 shrink-0 rounded-[8px] border-[#9bd8f3] text-xs font-semibold text-[#036987]"
                    >
                      <a
                        href={DEEPSEEK_KEYS_URL}
                        target="_blank"
                        rel="noreferrer"
                      >
                        去 DeepSeek 开放平台
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                  <div className="mt-4">
                    <Input
                      type="password"
                      value={textApiKey}
                      onChange={(event) => setTextApiKey(event.target.value)}
                      placeholder="DeepSeek API Key"
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-[8px] border-[#9bd8f3] font-semibold text-[#036987]"
                    disabled={testing || saving}
                    onClick={testSettings}
                  >
                    {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    测试配置
                  </Button>
                  <Button
                    type="submit"
                    className="h-11 rounded-[8px] bg-[#0ea5e9] font-semibold text-white hover:bg-[#0284c7]"
                    disabled={!canSave}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    保存并开始使用
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
