"use client"

import { useEffect, useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import QRCode from "qrcode"
import { Check, Gift, Hash, ImageIcon, Loader2, QrCode } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { MobileActionBar } from "@/components/mobile/mobile-shell"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import { formatCurrency, formatDateTime } from "@/lib/format"
import {
  CREDIT_UNIT_PRICE_FEN,
  CUSTOM_RECHARGE_MIN_CREDITS,
  DAILY_LOGIN_GIFT_CREDITS,
  GENERATION_COST_CREDITS,
  REGISTER_GIFT_CREDITS,
  creditsToGenerationCount,
} from "@/lib/pricing"
import {
  cacheWechatPayOpenidFromUrl,
  getWechatPayOpenidOrRedirect,
  invokeWechatJsapiPay,
  isWechatBrowser,
  type WechatJsapiPayParams,
} from "@/lib/wechat-jsapi-pay"

type RechargeMode = "times" | "credits"

const RECHARGE_MASCOT_IMAGE = GARDENER_BIRD_ASSETS.recharge

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function parsePositiveInteger(input: string) {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (!/^[1-9]\d*$/.test(trimmed)) return Number.NaN
  return Number(trimmed)
}

export default function RechargePage() {
  const { balance, wallet, refresh, refreshOrders } = useAuth()

  const [mode, setMode] = useState<RechargeMode>("times")
  const [inputValue, setInputValue] = useState("10")
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState<string | null>(null)
  const [currentOrderNo, setCurrentOrderNo] = useState<string | null>(null)
  const [currentCredits, setCurrentCredits] = useState<number | null>(null)
  const [currentAmountFen, setCurrentAmountFen] = useState<number | null>(null)
  const [currentExpiredAt, setCurrentExpiredAt] = useState<string | null>(null)
  const [checkingStatus, setCheckingStatus] = useState(false)
  const [wechatBrowser, setWechatBrowser] = useState(false)

  const estimate = useMemo(() => {
    const parsed = parsePositiveInteger(inputValue)
    const invalid = Number.isNaN(parsed)
    const empty = parsed === null
    const baseValue = typeof parsed === "number" && !invalid ? parsed : 0
    const credits =
      mode === "times" ? baseValue * GENERATION_COST_CREDITS : baseValue
    const generationCount = creditsToGenerationCount(credits)
    const amountFen = credits * CREDIT_UNIT_PRICE_FEN
    let message: string | null = null

    if (empty) {
      message = mode === "times" ? "请输入充值次数" : "请输入充值 AI 点数量"
    } else if (invalid) {
      message = "请输入正整数"
    } else if (credits < CUSTOM_RECHARGE_MIN_CREDITS) {
      message = `单次充值至少 ${CUSTOM_RECHARGE_MIN_CREDITS} 个 AI 点`
    }

    return {
      credits,
      generationCount,
      amountFen,
      message,
      canSubmit: !message,
    }
  }, [inputValue, mode])

  function clearPaymentDialogState() {
    setPaymentDialogOpen(false)
    setPaymentQrDataUrl(null)
    setCurrentOrderNo(null)
    setCurrentCredits(null)
    setCurrentAmountFen(null)
    setCurrentExpiredAt(null)
  }

  async function checkOrderStatus(options?: { withLoading?: boolean; orderNo?: string }) {
    const orderNo = options?.orderNo ?? currentOrderNo
    if (!orderNo) return false

    if (options?.withLoading) {
      setCheckingStatus(true)
      setError(null)
    }

    try {
      const data = await apiFetch<{
        order: {
          orderNo: string
          status: string
        }
      }>(`/api/orders/${orderNo}`)

      if (data.order.status === "paid") {
        const successMessage = `充值成功：${currentCredits ?? estimate.credits} 个 AI 点已到账`
        clearPaymentDialogState()
        setSuccess(successMessage)
        await Promise.allSettled([refresh(), refreshOrders()])
        return true
      }

      if (["closed", "failed"].includes(data.order.status)) {
        clearPaymentDialogState()
        setError("订单已关闭，请重新发起支付")
        return true
      }
    } catch (err) {
      if (options?.withLoading) {
        setError(err instanceof Error ? err.message : "刷新订单状态失败")
      }
    } finally {
      if (options?.withLoading) {
        setCheckingStatus(false)
      }
    }

    return false
  }

  async function waitForPaidOrder(orderNo: string) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const settled = await checkOrderStatus({ orderNo })
      if (settled) return
      await delay(1500)
    }

    setSuccess("支付已提交，到账状态会在微信回调完成后刷新")
  }

  async function onBuy() {
    if (!estimate.canSubmit) return

    setSubmitting(true)
    setSuccess(null)
    setError(null)

    try {
      const openid = isWechatBrowser() ? await getWechatPayOpenidOrRedirect() : null
      if (isWechatBrowser() && !openid) return

      const orderData = await apiFetch<{
        order: {
          orderNo: string
        }
      }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          credits: estimate.credits,
        }),
      })

      if (openid) {
        const paymentData = await apiFetch<{
          payment: {
            orderNo: string
            payParams: WechatJsapiPayParams
            amountFen: number
            expiredAt?: string | null
          }
        }>("/api/payments/wechat/jsapi", {
          method: "POST",
          body: JSON.stringify({
            orderNo: orderData.order.orderNo,
            openid,
          }),
        })

        setCurrentOrderNo(paymentData.payment.orderNo)
        setCurrentCredits(estimate.credits)
        setCurrentAmountFen(paymentData.payment.amountFen)
        setCurrentExpiredAt(paymentData.payment.expiredAt ?? null)
        await invokeWechatJsapiPay(paymentData.payment.payParams)
        await waitForPaidOrder(paymentData.payment.orderNo)
        return
      }

      const paymentData = await apiFetch<{
        payment: {
          paymentNo: string
          orderNo: string
          qrCodeUrl: string
          amountFen: number
          expiredAt?: string | null
        }
      }>("/api/payments/wechat/native", {
        method: "POST",
        body: JSON.stringify({
          orderNo: orderData.order.orderNo,
        }),
      })

      const qrDataUrl = await QRCode.toDataURL(paymentData.payment.qrCodeUrl, {
        margin: 1,
        width: 280,
      })

      setCurrentOrderNo(paymentData.payment.orderNo)
      setCurrentCredits(estimate.credits)
      setCurrentAmountFen(paymentData.payment.amountFen)
      setCurrentExpiredAt(paymentData.payment.expiredAt ?? null)
      setPaymentQrDataUrl(qrDataUrl)
      setPaymentDialogOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "发起支付失败")
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    const inWechat = isWechatBrowser()
    setWechatBrowser(inWechat)
    if (!inWechat) return

    void cacheWechatPayOpenidFromUrl().catch((err) => {
      setError(err instanceof Error ? err.message : "微信授权失败，请重新打开页面")
    })
  }, [])

  useEffect(() => {
    if (!paymentDialogOpen || !currentOrderNo) return

    const timer = window.setInterval(async () => {
      await checkOrderStatus()
    }, 2000)

    return () => {
      window.clearInterval(timer)
    }
  }, [currentOrderNo, currentCredits, paymentDialogOpen, refresh, refreshOrders])

  return (
    <div className="space-y-6 pb-36 md:pb-0">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight md:text-3xl">
          补充园丁 AI 点
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          每次园丁生图消耗 {GENERATION_COST_CREDITS} AI 点 · 当前可用
          <span className="ml-1 font-medium tabular-nums text-foreground">
            {balance}
          </span>
          <span className="ml-1">点</span>
        </p>
      </div>

      <section className="rounded-2xl border border-[#cdeaf6] bg-[linear-gradient(135deg,#f0fbff,#fffdf7)] p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-[#0f5f82] shadow-sm">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold tracking-tight">
                每日登录赠送说明
              </h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                每天首次登录自动获得 {DAILY_LOGIN_GIFT_CREDITS} 个每日 AI 点，当天有效、不累计。
                生成时优先使用每日 AI 点；充值获得的 AI 点长期有效，不会被每日刷新清空。
                新用户注册即赠 {REGISTER_GIFT_CREDITS} 个 AI 点。
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center md:min-w-[18rem]">
            <div className="rounded-2xl bg-white/80 px-3 py-2 shadow-sm">
              <div className="text-[11px] text-muted-foreground">当前可用</div>
              <div className="mt-1 font-serif text-xl font-semibold tabular-nums">
                {wallet.availableCredits}
              </div>
            </div>
            <div className="rounded-2xl bg-white/80 px-3 py-2 shadow-sm">
              <div className="text-[11px] text-muted-foreground">每日剩余</div>
              <div className="mt-1 font-serif text-xl font-semibold tabular-nums text-[#0f766e]">
                {wallet.dailyGiftCredits}
              </div>
            </div>
            <div className="rounded-2xl bg-white/80 px-3 py-2 shadow-sm">
              <div className="text-[11px] text-muted-foreground">长期点数</div>
              <div className="mt-1 font-serif text-xl font-semibold tabular-nums">
                {wallet.longTermCredits}
              </div>
            </div>
          </div>
        </div>
      </section>

      {success ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <Check className="h-4 w-4 text-foreground/70" />
          <span>{success}</span>
          <Link
            href="/dashboard"
            className="ml-auto text-xs text-muted-foreground hover:text-foreground"
          >
            返回概览 →
          </Link>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={mode === "times" ? "default" : "outline"}
              onClick={() => setMode("times")}
            >
              <ImageIcon className="h-4 w-4" />
              按次数充值
            </Button>
            <Button
              type="button"
              variant={mode === "credits" ? "default" : "outline"}
              onClick={() => setMode("credits")}
            >
              <Hash className="h-4 w-4" />
              按 AI 点充值
            </Button>
          </div>

          <div className="mt-6 space-y-2">
            <label className="text-sm font-medium" htmlFor="recharge-input">
              {mode === "times" ? "充值生图次数" : "充值 AI 点数量"}
            </label>
            <Input
              id="recharge-input"
              inputMode="numeric"
              pattern="[0-9]*"
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              placeholder={mode === "times" ? "例如 10" : "例如 80"}
            />
            <p className="text-xs text-muted-foreground">
              {mode === "times"
                ? `每次生图需要 ${GENERATION_COST_CREDITS} 个 AI 点`
                : `单次充值至少 ${CUSTOM_RECHARGE_MIN_CREDITS} 个 AI 点`}
            </p>
          </div>

          {estimate.message ? (
            <div className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {estimate.message}
            </div>
          ) : null}

          <Button
            className="mt-6 hidden w-full md:inline-flex"
            disabled={!estimate.canSubmit || submitting}
            onClick={() => void onBuy()}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                正在创建订单…
              </>
            ) : (
              wechatBrowser ? "微信内支付" : "生成微信支付码"
            )}
          </Button>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-muted-foreground">
                充值预估
              </div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                补充 AI 点后可以继续用园丁AI批量出图
              </p>
            </div>
            <div
              className="pointer-events-none relative h-24 w-24 shrink-0 overflow-hidden rounded-[1.5rem] border border-[#eadcc7] bg-[#fffdf7] shadow-[0_18px_46px_-34px_rgba(44,33,25,0.72)] md:h-28 md:w-28"
              aria-hidden="true"
            >
              <Image
                src={RECHARGE_MASCOT_IMAGE}
                alt=""
                fill
                sizes="(min-width: 768px) 112px, 96px"
                className="object-cover"
              />
            </div>
          </div>
          <dl className="mt-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm text-muted-foreground">到账 AI 点</dt>
              <dd className="font-serif text-3xl font-semibold tabular-nums">
                {estimate.credits}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm text-muted-foreground">可生图次数</dt>
              <dd className="text-lg font-medium tabular-nums">
                {estimate.generationCount} 次
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm text-muted-foreground">应付金额</dt>
              <dd className="text-lg font-medium tabular-nums">
                {formatCurrency(estimate.amountFen / 100)}
              </dd>
            </div>
          </dl>
          <p className="mt-5 text-xs text-muted-foreground">
            实际支付金额以后端订单和微信支付二维码为准。
          </p>
        </section>
      </div>

      <MobileActionBar
        className="bottom-[4.75rem]"
        meta={
          estimate.message ? (
            <span className="text-destructive">{estimate.message}</span>
          ) : (
            <span>
              到账 {estimate.credits} 个 AI 点 · 应付{" "}
              {formatCurrency(estimate.amountFen / 100)}
            </span>
          )
        }
      >
        <Button
          className="h-11 rounded-full"
          disabled={!estimate.canSubmit || submitting}
          onClick={() => void onBuy()}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              正在创建订单…
            </>
          ) : wechatBrowser ? (
            "微信内支付"
          ) : (
            "生成微信支付码"
          )}
        </Button>
      </MobileActionBar>

      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>微信扫码支付</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              当前订单：{currentOrderNo ?? "-"}
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground md:grid-cols-2">
              <div>
                金额：
                <span className="ml-1 font-medium text-foreground">
                  {currentAmountFen !== null ? formatCurrency(currentAmountFen / 100) : "-"}
                </span>
              </div>
              <div>
                失效时间：
                <span className="ml-1 font-medium text-foreground">
                  {currentExpiredAt ? formatDateTime(currentExpiredAt) : "-"}
                </span>
              </div>
            </div>

            {paymentQrDataUrl ? (
              <div className="flex flex-col items-center gap-3">
                <img
                  src={paymentQrDataUrl}
                  alt="微信扫码支付"
                  className="h-72 w-72 rounded-xl border border-border"
                />
                <p className="text-center text-sm text-muted-foreground">
                  请使用微信扫一扫完成支付，支付成功后页面会自动刷新到账状态。
                </p>
                <Button
                  variant="outline"
                  disabled={checkingStatus}
                  onClick={() => void checkOrderStatus({ withLoading: true })}
                >
                  {checkingStatus ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在刷新状态…
                    </>
                  ) : (
                    "我已完成支付，立即刷新"
                  )}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
                <QrCode className="h-5 w-5" />
                正在生成支付二维码…
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
