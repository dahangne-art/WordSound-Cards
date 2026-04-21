"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api-client"
import { cn } from "@/lib/utils"
import { DEFAULT_STYLE, STYLE_OPTIONS } from "@/lib/data"
import {
  DEFAULT_IMAGE_PROVIDER,
  getGenerationCost,
  getImageProviderLabel,
  IMAGE_PROVIDER_OPTIONS,
} from "@/lib/packages"
import { useAuth } from "@/lib/auth-context"
import type { CardStyle, ImageProvider } from "@/types/generator"

type Stage = "idle" | "expanding" | "drawing" | "done" | "error"

const DEMO_IMAGES = [
  {
    src: "/samples/aquarium.png",
    caption: "水族馆 · Aquarium",
  },
  {
    src: "/samples/train.png",
    caption: "高铁列车 · High-speed Train",
  },
]

export function Workbench() {
  const router = useRouter()
  const { user, balance, ready, refresh, refreshGenerations } = useAuth()

  const [input, setInput] = useState("")
  const [style, setStyle] = useState<CardStyle>(DEFAULT_STYLE)
  const [provider, setProvider] = useState<ImageProvider>(DEFAULT_IMAGE_PROVIDER)
  const [stage, setStage] = useState<Stage>("idle")
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [resultTitle, setResultTitle] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [demoIndex, setDemoIndex] = useState(0)

  const busy = stage === "expanding" || stage === "drawing"
  const hasResult = stage === "done" && !!imageUrl
  const generationCost = getGenerationCost(provider)
  const insufficient = ready && !!user && balance < generationCost

  useEffect(() => {
    if (hasResult || busy) return
    const timer = window.setInterval(() => {
      setDemoIndex((index) => (index + 1) % DEMO_IMAGES.length)
    }, 5000)

    return () => {
      window.clearInterval(timer)
    }
  }, [busy, hasResult])

  async function run(
    overrideInput?: string,
    overrideStyle?: CardStyle,
    overrideProvider?: ImageProvider,
  ) {
    const topic = (overrideInput ?? input).trim()
    const currentStyle = overrideStyle ?? style
    const currentProvider = overrideProvider ?? provider
    const currentCost = getGenerationCost(currentProvider)

    if (!topic || busy) return

    if (!user) {
      router.push("/login?next=/")
      return
    }

    if (balance < currentCost) {
      setError(`余额不足，当前模型需要 ${currentCost} credits`)
      return
    }

    setError(null)
    setStage("expanding")
    setImageUrl(null)
    setResultTitle(null)

    try {
      setStage("drawing")
      const data = await apiFetch<{
        generation: {
          topic: string
          style: string
          provider?: "jimeng" | "gemini"
          imageUrl: string | null
          cost: number
          status: string
          errorMessage?: string | null
        }
      }>("/api/generations", {
        method: "POST",
        body: JSON.stringify({
          topic,
          style: currentStyle,
          provider: currentProvider,
          requestId:
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        }),
      })

      if (!data.generation.imageUrl) {
        throw new Error(data.generation.errorMessage || "图片生成失败")
      }

      setImageUrl(data.generation.imageUrl)
      setResultTitle(data.generation.topic)
      setStage("done")
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (err) {
      console.error("[workbench] generation error:", err)
      setError(err instanceof Error ? err.message : "生成失败，请重试")
      setStage("error")
      await Promise.allSettled([refresh(), refreshGenerations()])
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    void run()
  }

  function handleDownload() {
    if (!imageUrl) return
    const link = document.createElement("a")
    link.href = imageUrl
    link.download = `${resultTitle ?? "vocab-card"}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const stageLabel =
    stage === "expanding"
      ? "正在整理场景与词汇…"
      : stage === "drawing"
        ? "正在绘制卡片…"
        : null

  return (
    <section className="mx-auto max-w-4xl px-6 pb-20 pt-12">
      <div className="flex flex-col items-center text-center">
        <h1 className="font-serif text-5xl font-semibold tracking-tight text-balance lg:text-6xl">
          一句话生成单词卡片
        </h1>
        <p className="mt-4 max-w-lg text-pretty text-muted-foreground">
          输入一个主题或一组单词，自动生成教学插画。
        </p>

        <form onSubmit={handleSubmit} className="mt-8 w-full max-w-2xl">
          <div className="rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="例如：机场候机厅的常见设施"
              rows={2}
              disabled={busy}
              className="resize-none border-0 bg-transparent px-3 py-2 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  void run()
                }
              }}
            />

            <div className="grid gap-2 px-2 pb-1 sm:grid-cols-2">
              {IMAGE_PROVIDER_OPTIONS.map((option) => {
                const active = provider === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setProvider(option.id)}
                    className={cn(
                      "rounded-2xl border px-3 py-2 text-left transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card hover:border-foreground/30 hover:bg-secondary/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">{option.label}</span>
                      <span
                        className={cn(
                          "text-[11px]",
                          active ? "text-background/80" : "text-muted-foreground",
                        )}
                      >
                        {getGenerationCost(option.id)} credits
                      </span>
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-[11px]",
                        active ? "text-background/70" : "text-muted-foreground",
                      )}
                    >
                      {option.priceLabel} · {option.description}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between gap-3 px-2 py-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                {STYLE_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStyle(item.id)}
                    disabled={busy}
                    className={cn(
                      "whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                      style === item.id
                        ? "bg-foreground text-background"
                        : "bg-secondary text-secondary-foreground hover:bg-secondary/70",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <Button
                type="submit"
                disabled={busy || !input.trim()}
                size="sm"
                className="h-9 rounded-full px-4"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    生成中
                  </>
                ) : (
                  <>
                    生成
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>

        <p className="mt-4 text-xs text-muted-foreground/70">
          试试输入：机场候机厅 / 厨房用具 / 水族馆 / 高铁列车
        </p>

        {ready && user ? (
          <p className="mt-2 text-xs text-muted-foreground/70">
            当前余额 <span className="tabular-nums">{balance}</span> credits ·
            当前模型 {getImageProviderLabel(provider)} · 生成一张消耗{" "}
            {generationCost} credits
          </p>
        ) : null}

        {insufficient ? (
          <div className="mt-3 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs">
            <span className="text-destructive">余额不足</span>
            <span className="text-muted-foreground">
              {getImageProviderLabel(provider)} 需要 {generationCost} credits
            </span>
            <Link
              href="/dashboard/recharge"
              className="font-medium underline underline-offset-2 hover:text-foreground"
            >
              去充值 →
            </Link>
          </div>
        ) : null}

        {error ? (
          <p className="mt-4 text-sm text-destructive">{error}</p>
        ) : null}
      </div>

      <div className="mt-14">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">
            {hasResult ? "你的单词卡片" : "示例效果"}
          </h2>
          {!hasResult && !busy ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                {DEMO_IMAGES.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      demoIndex === index ? "bg-foreground" : "bg-border",
                    )}
                    onClick={() => setDemoIndex(index)}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  onClick={() =>
                    setDemoIndex(
                      (index) => (index - 1 + DEMO_IMAGES.length) % DEMO_IMAGES.length,
                    )
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  onClick={() =>
                    setDemoIndex((index) => (index + 1) % DEMO_IMAGES.length)
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
          <div className="relative aspect-[16/9] bg-secondary">
            {hasResult ? (
              <Image
                src={imageUrl}
                alt="生成结果"
                fill
                className="object-cover"
                unoptimized
              />
            ) : (
              <Image
                src={DEMO_IMAGES[demoIndex]!.src}
                alt={DEMO_IMAGES[demoIndex]!.caption}
                fill
                className="object-cover"
                priority
              />
            )}

            {busy ? (
              <div className="absolute inset-0 grid place-items-center bg-background/65 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-foreground" />
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {stageLabel}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      这通常需要几秒到几十秒，请稍候。
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">
                {hasResult ? resultTitle || "生成完成" : DEMO_IMAGES[demoIndex]!.caption}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {hasResult
                  ? `${getImageProviderLabel(provider)} · ${STYLE_OPTIONS.find((item) => item.id === style)?.label ?? style}`
                  : "输入主题后即可生成你自己的教学单词卡片"}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {hasResult ? (
                <>
                  <Button variant="outline" size="sm" onClick={handleDownload}>
                    <Download className="h-4 w-4" />
                    下载
                  </Button>
                  <Button size="sm" onClick={() => void run()}>
                    <RefreshCw className="h-4 w-4" />
                    重新生成
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setInput(DEMO_IMAGES[demoIndex]!.caption)}>
                  使用示例主题
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
