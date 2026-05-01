"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import Image from "next/image"
import { useSearchParams } from "next/navigation"
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileImage,
  Loader2,
  MousePointerClick,
  PanelRightOpen,
  RefreshCw,
  RotateCw,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react"

import { AudioCardLoginDialog } from "@/components/generation/audio-card-login-dialog"
import { AudioCardWordList } from "@/components/generation/audio-card-word-list"
import {
  getInteractiveWordAudioLabel,
  getInteractiveWordAudioUrl,
  getInteractiveWordKey,
  InteractiveGenerationImage,
  type InteractiveDisplayWordPayload,
} from "@/components/generation/interactive-generation-image"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import { apiFetch } from "@/lib/api-client"
import { useOptionalAuth } from "@/lib/auth-context"
import { getPublicAudioCardAssetUrl } from "@/lib/generation-assets"
import { cn } from "@/lib/utils"
import type { PublicAudioCardPayload } from "@/types/generator"

const POLL_INTERVAL_MS = 5000
const AUDIO_CARD_WAITING_MASCOT_IMAGE = "/ip-concepts/ip-generating-loading.jpg"
const AUDIO_CARD_COACH_MASCOT_IMAGE = "/ip-concepts/ip-home-hero-assistant.jpg"
const AUDIO_CARD_COACH_STORAGE_KEY =
  "dancikapian:audio-card-coach-v2-dismissed"
const LOGIN_PROMPT_MIN_DELAY_MS = 5 * 60 * 1000
const LOGIN_PROMPT_MAX_DELAY_MS = 10 * 60 * 1000

type AudioCardCoachStep = "tap" | "list"

type PronunciationAudioLoadResult =
  | { status: "ready"; objectUrl: string }
  | { status: "failed" }

function isPendingAudioCardStatus(
  status?: PublicAudioCardPayload["status"] | null,
) {
  return status === "queued" || status === "processing"
}

function shouldPollForInteractiveMap(
  audioCard: PublicAudioCardPayload | null,
  wordCount: number,
) {
  if (audioCard?.status !== "success") return false

  const status = audioCard.interactiveMapStatus ?? "none"
  if (status === "processing") return true
  if (wordCount > 0) return false

  return (
    status === "failed" ||
    status === "skipped" ||
    status === "none"
  )
}

function formatCheckedAt(date: Date | null) {
  if (!date) return "等待首次刷新"

  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
}

function randomLoginPromptDelayMs() {
  const spread = LOGIN_PROMPT_MAX_DELAY_MS - LOGIN_PROMPT_MIN_DELAY_MS
  return LOGIN_PROMPT_MIN_DELAY_MS + Math.floor(Math.random() * spread)
}

function AudioCardStatusShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative h-full overflow-y-auto overflow-x-hidden bg-[#f7f3ec] text-[#211c16]">
      <div className="grid-paper pointer-events-none absolute inset-0 opacity-50" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/75 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#efe5d5]/90 to-transparent" />
      <div className="relative z-10 flex min-h-full items-center justify-center px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </div>
    </div>
  )
}

function AudioCardMascotBadge({
  title,
  description,
  className,
}: {
  title: string
  description: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-[8px] border border-[#d8c7a8] bg-white/78 p-3 text-left shadow-[0_18px_45px_rgba(52,42,31,0.10)]",
        className,
      )}
    >
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[8px] border border-[#eadcc7] bg-[#fffdf7]">
        <Image
          src={AUDIO_CARD_WAITING_MASCOT_IMAGE}
          alt=""
          fill
          sizes="64px"
          className="object-cover"
        />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[#2d241a]">{title}</div>
        <div className="mt-1 text-xs leading-5 text-[#756a5d]">
          {description}
        </div>
      </div>
    </div>
  )
}

function AudioCardInitialLoadingScreen() {
  return (
    <AudioCardStatusShell>
      <div className="w-full max-w-xl text-center">
        <AudioCardMascotBadge
          className="mx-auto max-w-sm"
          title="词卡小助手正在打开页面"
          description="正在读取词卡状态和邀请信息，请稍等。"
        />
        <div className="mt-5 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#b85f17]" />
        </div>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
          正在打开词卡网站
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#756a5d]">
          正在读取词卡状态和邀请信息，请稍等。
        </p>

        <div className="mt-8 overflow-hidden rounded-[8px] border border-[#d9ccb4] bg-white/70 p-4 text-left shadow-[0_22px_60px_rgba(52,42,31,0.10)]">
          <div className="audio-card-breathe aspect-[4/3] rounded-[6px] border border-[#e5dbc8] bg-[#fffaf2] p-5">
            <div className="h-5 w-32 rounded-full bg-[#d8c7a8]/70" />
            <div className="mt-7 space-y-3">
              <div className="h-3 w-5/6 rounded-full bg-[#eadfca]" />
              <div className="h-3 w-2/3 rounded-full bg-[#eadfca]" />
              <div className="h-3 w-4/5 rounded-full bg-[#eadfca]" />
            </div>
            <div className="mt-8 grid grid-cols-3 gap-3">
              <div className="h-16 rounded-[6px] bg-[#f3ead9]" />
              <div className="h-16 rounded-[6px] bg-[#ead9bd]" />
              <div className="h-16 rounded-[6px] bg-[#f3ead9]" />
            </div>
          </div>
        </div>
      </div>
    </AudioCardStatusShell>
  )
}

function PendingCardPreview({
  status,
}: {
  status: Extract<PublicAudioCardPayload["status"], "queued" | "processing">
}) {
  const chips =
    status === "queued"
      ? ["排队", "等待绘制", "准备识别"]
      : ["绘制中", "标注单词", "准备发音"]

  return (
    <div className="relative overflow-hidden rounded-[8px] border border-[#d9ccb4] bg-white/80 p-3 shadow-[0_24px_70px_rgba(52,42,31,0.13)]">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[6px] border border-[#e5dbc8] bg-[#fff8ec] p-5">
        <div className="audio-card-scan absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
        <div className="relative flex h-full flex-col">
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-28 rounded-full bg-[#d6c09a]" />
            <div className="h-8 w-8 rounded-[6px] border border-[#d8c7a8] bg-[#f8edd8]" />
          </div>

          <div className="mt-8 grid flex-1 grid-cols-[1.1fr_0.9fr] gap-4">
            <div className="space-y-3">
              <div className="h-5 w-4/5 rounded-full bg-[#caa46d]/70" />
              <div className="h-3 w-full rounded-full bg-[#eadfca]" />
              <div className="h-3 w-2/3 rounded-full bg-[#eadfca]" />
              <div className="mt-6 grid grid-cols-2 gap-2">
                <div className="h-11 rounded-[6px] bg-[#f0dfc2]" />
                <div className="h-11 rounded-[6px] bg-[#e6cfaa]" />
              </div>
            </div>
            <div className="audio-card-breathe rounded-[7px] border border-[#dfd2ba] bg-[#f5e8d2]" />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {chips.map((chip, index) => (
              <span
                key={chip}
                className="h-7 rounded-full border border-[#d8c7a8] bg-white/70 px-3 py-1 text-xs font-medium text-[#7a6140]"
                style={{ animationDelay: `${index * 120}ms` }}
              >
                {chip}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function StatusStage({
  icon: Icon,
  title,
  description,
  state,
}: {
  icon: LucideIcon
  title: string
  description: string
  state: "done" | "current" | "waiting"
}) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-[8px] border p-3 transition",
        state === "current"
          ? "border-[#d98a33] bg-[#fff4e4]"
          : "border-[#e1d6c5] bg-white/65",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border",
          state === "done"
            ? "border-[#7b9b72] bg-[#edf6e8] text-[#3f6f3b]"
            : state === "current"
              ? "border-[#d98a33] bg-white text-[#b85f17]"
              : "border-[#dfd2ba] bg-[#f8f1e6] text-[#9a8a76]",
        )}
      >
        {state === "done" ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : state === "current" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Icon className="h-4 w-4" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#2d241a]">
          {title}
        </span>
        <span className="mt-0.5 block text-xs leading-5 text-[#756a5d]">
          {description}
        </span>
      </span>
    </div>
  )
}

function AudioCardPendingScreen({
  audioCard,
  refreshing,
  pollError,
  lastCheckedAt,
  canOpenLogin,
  onRefresh,
  onOpenLogin,
}: {
  audioCard: PublicAudioCardPayload
  refreshing: boolean
  pollError: string | null
  lastCheckedAt: Date | null
  canOpenLogin: boolean
  onRefresh: () => void
  onOpenLogin: () => void
}) {
  const status = audioCard.status === "queued" ? "queued" : "processing"
  const headline =
    status === "queued" ? "词卡网站已创建，正在排队" : "词卡正在生成中"
  const body =
    status === "queued"
      ? "二维码和邀请关系已经生效，页面会自动等待生成任务开始。"
      : "正在生成图片、定位单词并准备发音入口，完成后会自动切换到词卡。"
  const stages =
    status === "queued"
      ? [
          {
            icon: Clock3,
            title: "等待生成资源",
            description: "公开链接和邀请码已经准备好",
            state: "current" as const,
          },
          {
            icon: FileImage,
            title: "生成词卡图片",
            description: "进入生成后会开始绘制词卡",
            state: "waiting" as const,
          },
          {
            icon: Sparkles,
            title: "准备单词发音",
            description: "图片完成后会整理可点击单词",
            state: "waiting" as const,
          },
        ]
      : [
          {
            icon: CheckCircle2,
            title: "公开链接已创建",
            description: "扫码进入的用户会保留邀请信息",
            state: "done" as const,
          },
          {
            icon: FileImage,
            title: "生成词卡内容",
            description: "正在绘制图片并建立单词热区",
            state: "current" as const,
          },
          {
            icon: Sparkles,
            title: "准备播放体验",
            description: "完成后可点击单词播放发音",
            state: "waiting" as const,
          },
        ]

  return (
    <AudioCardStatusShell>
      <div className="grid w-full max-w-6xl items-center gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#d8c7a8] bg-white/75 px-3 py-1.5 text-xs font-medium text-[#7a6140] shadow-sm">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#d98a33] opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#b85f17]" />
            </span>
            每 {POLL_INTERVAL_MS / 1000} 秒自动刷新
          </div>

          <h1 className="mt-5 max-w-3xl text-3xl font-semibold tracking-tight text-[#211c16] sm:text-5xl">
            {headline}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-[#6f6255]">
            {audioCard.title ? `“${audioCard.title}” ` : ""}
            {body}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              className="rounded-[8px] bg-[#b85f17] px-4 hover:bg-[#9f4e12]"
              onClick={onRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                className={cn("h-4 w-4", refreshing ? "animate-spin" : "")}
              />
              {refreshing ? "刷新中" : "立即刷新"}
            </Button>
            {canOpenLogin ? (
              <Button
                type="button"
                variant="outline"
                className="rounded-[8px] border-[#d8c7a8] bg-white/70 hover:bg-white"
                onClick={onOpenLogin}
              >
                登录后继续使用
              </Button>
            ) : null}
          </div>

          <div className="mt-5 text-sm text-[#7a6e62]" aria-live="polite">
            {refreshing
              ? "正在检查最新状态"
              : `上次检查：${formatCheckedAt(lastCheckedAt)}`}
            {pollError ? (
              <span className="ml-2 text-[#a04716]">{pollError}</span>
            ) : null}
          </div>
        </section>

        <aside className="min-w-0">
          <AudioCardMascotBadge
            className="mb-3"
            title="词卡小助手正在整理"
            description={
              status === "queued"
                ? "已经收到扫码访问，正在等绘制任务开始。"
                : "正在准备图片、单词热区和发音入口。"
            }
          />
          <PendingCardPreview status={status} />
          <div className="mt-3 space-y-2">
            {stages.map((stage) => (
              <StatusStage
                key={stage.title}
                icon={stage.icon}
                title={stage.title}
                description={stage.description}
                state={stage.state}
              />
            ))}
          </div>
        </aside>
      </div>
    </AudioCardStatusShell>
  )
}

function AudioCardFailedScreen({
  audioCard,
  refreshing,
  onRefresh,
}: {
  audioCard: PublicAudioCardPayload
  refreshing: boolean
  onRefresh: () => void
}) {
  return (
    <AudioCardStatusShell>
      <div className="w-full max-w-2xl rounded-[8px] border border-[#e2c4b6] bg-white/80 p-6 text-center shadow-[0_24px_70px_rgba(52,42,31,0.12)] sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[8px] border border-[#e2c4b6] bg-[#fff2ec] text-[#b24622]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">
          这张词卡暂时不可用
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#756a5d]">
          {audioCard.title
            ? `“${audioCard.title}” 没有生成成功。可以稍后刷新，或让创建者重新生成。`
            : "这张词卡没有生成成功。可以稍后刷新，或让创建者重新生成。"}
        </p>
        <Button
          type="button"
          className="mt-6 rounded-[8px]"
          onClick={onRefresh}
          disabled={refreshing}
        >
          <RefreshCw
            className={cn("h-4 w-4", refreshing ? "animate-spin" : "")}
          />
          {refreshing ? "刷新中" : "重新检查"}
        </Button>
      </div>
    </AudioCardStatusShell>
  )
}

function AudioCardUnavailableScreen({
  message,
  onRefresh,
}: {
  message: string
  onRefresh: () => void
}) {
  return (
    <AudioCardStatusShell>
      <div className="w-full max-w-lg rounded-[8px] border border-[#e2c4b6] bg-white/80 p-6 text-center shadow-[0_24px_70px_rgba(52,42,31,0.12)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[8px] border border-[#e2c4b6] bg-[#fff2ec] text-[#b24622]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold">词卡打开失败</h1>
        <p className="mt-2 text-sm leading-6 text-[#756a5d]">{message}</p>
        <Button
          type="button"
          variant="outline"
          className="mt-5 rounded-[8px] border-[#d8c7a8] bg-white/70"
          onClick={onRefresh}
        >
          <RefreshCw className="h-4 w-4" />
          重新加载
        </Button>
      </div>
    </AudioCardStatusShell>
  )
}

function AudioCardInteractionNotice({
  status,
  refreshing,
  onRefresh,
}: {
  status: PublicAudioCardPayload["interactiveMapStatus"]
  refreshing: boolean
  onRefresh: () => void
}) {
  const normalizedStatus = status ?? "none"
  const copy =
    normalizedStatus === "processing"
      ? {
          title: "单词正在解析中",
          description: "图片已经生成，正在定位可点击的单词位置。",
          busy: true,
        }
      : normalizedStatus === "failed"
        ? {
            title: "单词正在解析中",
            description: "图片已经生成，系统正在后台继续定位可点击单词。",
            busy: true,
          }
        : normalizedStatus === "skipped"
          ? {
              title: "单词热区还没准备好",
              description: "正在重新检查这张词卡能否生成可点击单词。",
              busy: true,
            }
          : {
              title: "正在准备可点击单词",
              description: "单词列表生成后，点击图片或右侧单词即可播放发音。",
              busy: true,
            }

  return (
    <div
      className="absolute bottom-4 left-4 z-20 max-w-[calc(100vw-2rem)] rounded-[8px] border border-[#d8c7a8] bg-background/95 p-3 shadow-[0_18px_45px_rgba(31,27,22,0.16)] backdrop-blur sm:max-w-sm"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-[#d8c7a8] bg-[#fff4e4] text-[#b85f17]">
          {copy.busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MousePointerClick className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground">
            {copy.title}
          </div>
          <div className="mt-1 text-xs leading-5 text-muted-foreground">
            {copy.description}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 h-7 rounded-[6px] px-2 text-xs"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing ? "animate-spin" : "")}
            />
            {refreshing ? "刷新中" : "刷新状态"}
          </Button>
        </div>
      </div>
    </div>
  )
}

function AudioCardCoachBubble({
  step,
  wordCount,
  wordListOpen,
  onNext,
  onDismiss,
  onOpenWordList,
}: {
  step: AudioCardCoachStep
  wordCount: number
  wordListOpen: boolean
  onNext: () => void
  onDismiss: () => void
  onOpenWordList: () => void
}) {
  const copy =
    step === "tap"
      ? {
          stepLabel: "1 / 2",
          title: "先点图里的英文词牌",
          description:
            "小助手已高亮一个可点位置，点任意英文词牌就能听发音。",
          action: "下一步",
        }
      : {
          stepLabel: "2 / 2",
          title: "也可以从词表试听",
          description: `${wordCount} 个单词都整理好了，打开词表后可以逐个播放。`,
          action: wordListOpen ? "知道了" : "打开词表",
        }

  function handlePrimaryAction() {
    if (step === "tap") {
      onNext()
      return
    }

    if (wordListOpen) {
      onDismiss()
      return
    }

    onOpenWordList()
  }

  return (
    <aside
      className="audio-card-coach-pop absolute left-3 top-3 z-40 max-w-[calc(100vw-6.75rem)] rounded-[8px] border border-[#d8c7a8] bg-[#fffaf2]/96 p-2 text-[#2d241a] shadow-[0_18px_50px_rgba(31,27,22,0.18)] backdrop-blur sm:left-4 sm:top-4 sm:max-w-sm lg:max-w-md"
      aria-label="音频词卡体验引导"
    >
      <div className="flex items-start gap-2.5">
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[#eadcc7] bg-white shadow-[0_10px_24px_rgba(184,95,23,0.12)]">
          <Image
            src={AUDIO_CARD_COACH_MASCOT_IMAGE}
            alt=""
            fill
            sizes="44px"
            className="object-cover"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold leading-5">
                <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-[#b85f17]" />
                <span className="truncate">{copy.title}</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-4 text-[#756a5d]">
                {copy.description}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-full border border-[#eadcc7] bg-white/70 px-2 py-0.5 text-[10px] font-semibold text-[#8a6742]">
                {copy.stepLabel}
              </span>
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-[6px] bg-[#b85f17] px-2.5 text-[11px] text-white hover:bg-[#9f4e12]"
                onClick={handlePrimaryAction}
              >
                {copy.action}
                {step === "tap" ? (
                  <ArrowRight className="h-3.5 w-3.5" />
                ) : !wordListOpen ? (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                ) : null}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-[6px] text-[#7a6140] hover:bg-[#f1e3cf]"
            onClick={onDismiss}
            aria-label="关闭引导"
            title="关闭引导"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </aside>
  )
}

export function AudioCardPageClient({
  generationNo,
  initialAudioCard = null,
  initialError = null,
}: {
  generationNo: string
  initialAudioCard?: PublicAudioCardPayload | null
  initialError?: string | null
}) {
  const searchParams = useSearchParams()
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const ready = auth?.ready ?? false
  const [audioCard, setAudioCard] = useState<PublicAudioCardPayload | null>(
    initialAudioCard,
  )
  const [loading, setLoading] = useState(!initialAudioCard && !initialError)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(initialError)
  const [pollError, setPollError] = useState<string | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null)
  const [wordListOpen, setWordListOpen] = useState(false)
  const [imageRotation, setImageRotation] = useState(0)
  const [rotationScale, setRotationScale] = useState(1)
  const [activeWordKey, setActiveWordKey] = useState<string | null>(null)
  const [playMessage, setPlayMessage] = useState("")
  const [loginDialogOpen, setLoginDialogOpen] = useState(false)
  const [coachReady, setCoachReady] = useState(false)
  const [coachDismissed, setCoachDismissed] = useState(false)
  const [coachStep, setCoachStep] = useState<AudioCardCoachStep>("tap")
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioObjectUrlsRef = useRef<Map<string, string>>(new Map())
  const audioLoadPromisesRef = useRef<
    Map<string, Promise<PronunciationAudioLoadResult>>
  >(new Map())
  const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loginPromptTimerRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const imageViewportRef = useRef<HTMLDivElement | null>(null)

  const loadAudioCard = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent === true
      if (silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
        setError(null)
      }
      setPollError(null)

      try {
        const data = await apiFetch<{ audioCard: PublicAudioCardPayload }>(
          `/api/audio-cards/${generationNo}?_=${Date.now()}`,
          { cache: "no-store" },
        )
        setAudioCard(data.audioCard)
        setLastCheckedAt(new Date())
      } catch (err) {
        const message = err instanceof Error ? err.message : "音频卡片加载失败"
        if (silent) {
          setPollError("状态刷新失败，会继续自动重试")
        } else {
          setError(message)
        }
      } finally {
        if (silent) {
          setRefreshing(false)
        } else {
          setLoading(false)
        }
      }
    },
    [generationNo],
  )

  useEffect(() => {
    if (initialAudioCard || initialError) return

    void loadAudioCard()
  }, [initialAudioCard, initialError, loadAudioCard])

  useEffect(() => {
    try {
      setCoachDismissed(
        window.localStorage.getItem(AUDIO_CARD_COACH_STORAGE_KEY) === "1",
      )
    } catch {
      setCoachDismissed(false)
    } finally {
      setCoachReady(true)
    }
  }, [])

  const audioCardStatus = audioCard?.status

  useEffect(() => {
    if (!isPendingAudioCardStatus(audioCardStatus)) return

    const interval = window.setInterval(() => {
      void loadAudioCard({ silent: true })
    }, POLL_INTERVAL_MS)

    return () => window.clearInterval(interval)
  }, [audioCardStatus, loadAudioCard])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      if (activeTimerRef.current) {
        clearTimeout(activeTimerRef.current)
      }
      if (loginPromptTimerRef.current) {
        window.clearTimeout(loginPromptTimerRef.current)
      }
      audioRef.current?.pause()
      audioLoadPromisesRef.current.clear()
      for (const objectUrl of audioObjectUrlsRef.current.values()) {
        URL.revokeObjectURL(objectUrl)
      }
      audioObjectUrlsRef.current.clear()
    }
  }, [])

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)")
    const syncWordListDefault = () => {
      setWordListOpen(mediaQuery.matches)
    }

    syncWordListDefault()
    mediaQuery.addEventListener("change", syncWordListDefault)

    return () => {
      mediaQuery.removeEventListener("change", syncWordListDefault)
    }
  }, [generationNo])

  const previewUrl =
    audioCard?.status === "success"
      ? getPublicAudioCardAssetUrl(audioCard.generationNo)
      : null
  const words = useMemo(
    () =>
      audioCard?.status === "success"
        ? (audioCard.interactiveMap?.words ?? [])
        : [],
    [audioCard],
  )
  const hasPlayableWords = words.length > 0
  const coachVisible = coachReady && hasPlayableWords && !coachDismissed
  const coachWordKey =
    coachVisible && coachStep === "tap" && words[0]
      ? getInteractiveWordKey(words[0])
      : null
  const displayActiveWordKey = activeWordKey ?? coachWordKey
  const sourceImageWidth = audioCard?.interactiveMap?.imageWidth ?? 0
  const sourceImageHeight = audioCard?.interactiveMap?.imageHeight ?? 0
  const shouldPollInteractiveMap = shouldPollForInteractiveMap(
    audioCard,
    words.length,
  )

  useEffect(() => {
    const viewport = imageViewportRef.current
    if (!viewport) return
    const viewportElement = viewport

    function measureRotationScale() {
      const rect = viewportElement.getBoundingClientRect()
      const sideways = imageRotation % 180 !== 0
      if (
        !sideways ||
        sourceImageWidth <= 0 ||
        sourceImageHeight <= 0 ||
        rect.width <= 0 ||
        rect.height <= 0
      ) {
        setRotationScale(1)
        return
      }

      const imageAspectRatio = sourceImageWidth / sourceImageHeight
      const fittedWidth = Math.min(rect.width, rect.height * imageAspectRatio)
      const nextScale =
        fittedWidth > 0 ? Math.max(1, rect.height / fittedWidth) : 1

      setRotationScale(Number(nextScale.toFixed(3)))
    }

    measureRotationScale()
    const resizeObserver = new ResizeObserver(measureRotationScale)
    resizeObserver.observe(viewportElement)
    window.addEventListener("orientationchange", measureRotationScale)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("orientationchange", measureRotationScale)
    }
  }, [imageRotation, sourceImageHeight, sourceImageWidth, wordListOpen])

  useEffect(() => {
    if (!shouldPollInteractiveMap) return

    const interval = window.setInterval(() => {
      void loadAudioCard({ silent: true })
    }, POLL_INTERVAL_MS)

    return () => window.clearInterval(interval)
  }, [loadAudioCard, shouldPollInteractiveMap])

  useEffect(() => {
    if (!ready || user || audioCard?.status !== "success") return

    const timeout = window.setTimeout(() => {
      setLoginDialogOpen(true)
    }, randomLoginPromptDelayMs())
    loginPromptTimerRef.current = timeout

    return () => {
      window.clearTimeout(timeout)
      if (loginPromptTimerRef.current === timeout) {
        loginPromptTimerRef.current = null
      }
    }
  }, [audioCard?.status, ready, user])

  const dismissCoachBubble = useCallback(() => {
    setCoachDismissed(true)
    try {
      window.localStorage.setItem(AUDIO_CARD_COACH_STORAGE_KEY, "1")
    } catch {
      // Ignore storage failures; the in-memory dismissal is enough.
    }
  }, [])

  function openWordListFromCoach() {
    setWordListOpen(true)
    dismissCoachBubble()
  }

  const effectiveInviteCode = useMemo(() => {
    const inviteFromUrl = searchParams.get("invite")?.trim()
    if (inviteFromUrl) return inviteFromUrl

    return audioCard?.inviteCode?.trim() || null
  }, [audioCard?.inviteCode, searchParams])
  const nextPath = `/audio-card/${generationNo}`
  const headerLoginHref = useMemo(() => {
    const params = new URLSearchParams({ next: nextPath })
    if (effectiveInviteCode) {
      params.set("invite", effectiveInviteCode)
    }

    return `/login?${params.toString()}`
  }, [effectiveInviteCode, nextPath])

  const loadWordAudio = useCallback(
    async (
      word: InteractiveDisplayWordPayload,
    ): Promise<PronunciationAudioLoadResult> => {
      const audioUrl = getInteractiveWordAudioUrl(word)
      const cachedObjectUrl = audioObjectUrlsRef.current.get(audioUrl)
      if (cachedObjectUrl) {
        return { status: "ready", objectUrl: cachedObjectUrl }
      }

      const pendingLoad = audioLoadPromisesRef.current.get(audioUrl)
      if (pendingLoad) return pendingLoad

      const loadPromise = (async (): Promise<PronunciationAudioLoadResult> => {
        try {
          const response = await fetch(audioUrl, {
            cache: "force-cache",
            credentials: "same-origin",
          })
          if (!response.ok) return { status: "failed" }

          const blob = await response.blob()
          if (!blob.size || !mountedRef.current) return { status: "failed" }

          const existingObjectUrl = audioObjectUrlsRef.current.get(audioUrl)
          if (existingObjectUrl) {
            return { status: "ready", objectUrl: existingObjectUrl }
          }

          const objectUrl = URL.createObjectURL(blob)
          if (!mountedRef.current) {
            URL.revokeObjectURL(objectUrl)
            return { status: "failed" }
          }

          audioObjectUrlsRef.current.set(audioUrl, objectUrl)
          return { status: "ready", objectUrl }
        } catch {
          return { status: "failed" }
        } finally {
          audioLoadPromisesRef.current.delete(audioUrl)
        }
      })()

      audioLoadPromisesRef.current.set(audioUrl, loadPromise)
      return loadPromise
    },
    [],
  )

  useEffect(() => {
    const availableAudioUrls = new Set(words.map(getInteractiveWordAudioUrl))
    for (const [audioUrl, objectUrl] of audioObjectUrlsRef.current) {
      if (availableAudioUrls.has(audioUrl)) continue
      URL.revokeObjectURL(objectUrl)
      audioObjectUrlsRef.current.delete(audioUrl)
    }
  }, [words])

  useEffect(() => {
    if (!hasPlayableWords) return

    const preloadWordsByUrl = new Map<string, InteractiveDisplayWordPayload>()
    for (const word of words) {
      const audioUrl = getInteractiveWordAudioUrl(word)
      if (!preloadWordsByUrl.has(audioUrl)) {
        preloadWordsByUrl.set(audioUrl, word)
      }
    }

    for (const word of preloadWordsByUrl.values()) {
      void loadWordAudio(word)
    }
  }, [hasPlayableWords, loadWordAudio, words])

  async function playWord(word: InteractiveDisplayWordPayload) {
    const audio = audioRef.current ?? new Audio()
    audioRef.current = audio
    audio.pause()
    audio.currentTime = 0

    const label = getInteractiveWordAudioLabel(word)
    setActiveWordKey(getInteractiveWordKey(word))
    setPlayMessage(`正在播放 ${label}`)
    if (activeTimerRef.current) {
      clearTimeout(activeTimerRef.current)
    }
    activeTimerRef.current = setTimeout(() => {
      setActiveWordKey(null)
    }, 1200)

    try {
      const result = await loadWordAudio(word)
      if (result.status !== "ready") {
        throw new Error("发音加载失败")
      }

      audio.src = result.objectUrl
      await audio.play()
    } catch {
      setPlayMessage(`${label} 发音加载失败`)
    }
  }

  function handleWordClick(word: InteractiveDisplayWordPayload) {
    if (!coachDismissed) {
      dismissCoachBubble()
    }

    void playWord(word)
  }

  function handleLoginDialogOpenChange(open: boolean) {
    setLoginDialogOpen(open)
  }

  function handleLoginSuccess() {
    setPlayMessage("登录成功")
  }

  function handleManualRefresh() {
    void loadAudioCard({ silent: true })
  }

  function handleRotateImage() {
    setImageRotation((current) => (current + 90) % 360)
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader loginHref={headerLoginHref} />
      </div>
      <main className="relative h-[100dvh] overflow-hidden bg-[#f7f3ec] md:h-[calc(100dvh-4rem)]">
        {loading ? (
          <AudioCardInitialLoadingScreen />
        ) : error ? (
          <AudioCardUnavailableScreen
            message={error}
            onRefresh={() => void loadAudioCard()}
          />
        ) : audioCard && isPendingAudioCardStatus(audioCard.status) ? (
          <AudioCardPendingScreen
            audioCard={audioCard}
            refreshing={refreshing}
            pollError={pollError}
            lastCheckedAt={lastCheckedAt}
            canOpenLogin={ready && !user}
            onRefresh={handleManualRefresh}
            onOpenLogin={() => setLoginDialogOpen(true)}
          />
        ) : audioCard?.status === "failed" ? (
          <AudioCardFailedScreen
            audioCard={audioCard}
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
          />
        ) : audioCard?.status === "success" ? (
          <>
            <section
              className={cn(
                "absolute inset-0 grid place-items-center transition-[right] duration-300 ease-out",
                wordListOpen ? "landscape:right-[21.5rem] lg:right-[21.5rem]" : "",
              )}
            >
              <div
                ref={imageViewportRef}
                className={cn(
                  "h-full w-full px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-5",
                  wordListOpen
                    ? "pb-[45dvh] landscape:pb-2 lg:pb-5"
                    : "",
                )}
              >
                <InteractiveGenerationImage
                  assetUrl={previewUrl}
                  fallbackSrc={audioCard.imageUrl}
                  alt={audioCard.title ?? audioCard.topic}
                  interactiveMap={audioCard.interactiveMap}
                  className="object-contain drop-shadow-[0_18px_45px_rgba(31,27,22,0.18)]"
                  containerClassName="transition-transform duration-300 ease-out will-change-transform"
                  containerStyle={{
                    transform: `rotate(${imageRotation}deg) scale(${rotationScale})`,
                    transformOrigin: "center center",
                  }}
                  priority
                  sizes={
                    wordListOpen
                      ? "(min-width: 1024px) calc(100vw - 22rem), 100vw"
                      : "100vw"
                  }
                  hotspotVariant="invisible"
                  activeWordKey={displayActiveWordKey}
                  onWordClick={handleWordClick}
                />
              </div>
            </section>

            {!hasPlayableWords ? (
              <AudioCardInteractionNotice
                status={audioCard.interactiveMapStatus}
                refreshing={refreshing}
                onRefresh={handleManualRefresh}
              />
            ) : null}

            <div
              className={cn(
                "absolute right-3 top-3 z-30 flex gap-2 transition-[right] duration-300",
                wordListOpen
                  ? "landscape:right-[22.25rem] lg:right-[22.25rem]"
                  : "",
              )}
            >
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="h-9 w-9 rounded-full bg-background/95 shadow-lg backdrop-blur hover:bg-background"
                onClick={handleRotateImage}
                aria-label="顺时针旋转词卡"
                title="旋转词卡"
              >
                <RotateCw className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="h-9 w-9 rounded-full bg-background/95 shadow-lg backdrop-blur hover:bg-background"
                onClick={() => setWordListOpen((open) => !open)}
                aria-label={wordListOpen ? "隐藏单词列表" : "显示单词列表"}
                title={wordListOpen ? "隐藏单词列表" : "显示单词列表"}
              >
                <PanelRightOpen
                  className={cn(
                    "h-4 w-4 transition-transform",
                    wordListOpen ? "rotate-180" : "",
                  )}
                />
              </Button>
            </div>

            {coachVisible ? (
              <AudioCardCoachBubble
                step={coachStep}
                wordCount={words.length}
                wordListOpen={wordListOpen}
                onNext={() => setCoachStep("list")}
                onDismiss={dismissCoachBubble}
                onOpenWordList={openWordListFromCoach}
              />
            ) : null}

            {wordListOpen ? (
              <AudioCardWordList
                words={words}
                activeWordKey={activeWordKey}
                className="absolute inset-x-3 bottom-3 top-auto z-20 h-[42dvh] w-auto max-w-none landscape:inset-x-auto landscape:bottom-3 landscape:right-3 landscape:top-3 landscape:h-auto landscape:w-[20rem] lg:inset-x-auto lg:bottom-4 lg:right-4 lg:top-4 lg:h-auto lg:w-[20rem]"
                onClose={() => setWordListOpen(false)}
                onWordClick={handleWordClick}
              />
            ) : null}
          </>
        ) : null}

        {auth ? (
          <AudioCardLoginDialog
            open={loginDialogOpen}
            nextPath={nextPath}
            inviteCode={effectiveInviteCode}
            onOpenChange={handleLoginDialogOpenChange}
            onLoginSuccess={handleLoginSuccess}
          />
        ) : null}

        <span className="sr-only" aria-live="polite">
          {playMessage}
        </span>
      </main>
    </div>
  )
}
