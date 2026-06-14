"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import QRCode from "qrcode"
import { Check, Crown, Gift, Loader2, QrCode, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MobileActionBar } from "@/components/mobile/mobile-shell"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import { formatCurrency, formatDateTime } from "@/lib/format"
import {
  VIP_MONTHLY_GENERATION_COUNT,
  VIP_MONTHLY_GIFT_CREDITS,
} from "@/lib/pricing"
import {
  cacheWechatPayOpenidFromUrl,
  getWechatPayOpenidOrRedirect,
  invokeWechatJsapiPay,
  isWechatBrowser,
  type WechatJsapiPayParams,
} from "@/lib/wechat-jsapi-pay"
import type { MembershipPlan } from "@/types/user"

const VIP_MASCOT_IMAGE = GARDENER_BIRD_ASSETS.vip

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export default function MembershipPage() {
  const { user, refresh } = useAuth()

  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [loadingPlans, setLoadingPlans] = useState(true)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState<string | null>(null)
  const [currentOrderNo, setCurrentOrderNo] = useState<string | null>(null)
  const [currentPlanName, setCurrentPlanName] = useState<string | null>(null)
  const [currentAmountFen, setCurrentAmountFen] = useState<number | null>(null)
  const [currentExpiredAt, setCurrentExpiredAt] = useState<string | null>(null)
  const [checkingStatus, setCheckingStatus] = useState(false)
  const [wechatBrowser, setWechatBrowser] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const data = await apiFetch<{ plans: MembershipPlan[] }>("/api/membership/plans")
        setPlans(data.plans)
      } catch (err) {
        setError(err instanceof Error ? err.message : "会员套餐加载失败")
      } finally {
        setLoadingPlans(false)
      }
    })()
  }, [])

  useEffect(() => {
    const inWechat = isWechatBrowser()
    setWechatBrowser(inWechat)
    if (!inWechat) return

    void cacheWechatPayOpenidFromUrl().catch((err) => {
      setError(err instanceof Error ? err.message : "微信授权失败，请重新打开页面")
    })
  }, [])

  function clearPaymentDialogState() {
    setPaymentDialogOpen(false)
    setPaymentQrDataUrl(null)
    setCurrentOrderNo(null)
    setCurrentPlanName(null)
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
          status: string
        }
      }>(`/api/orders/${orderNo}`)

      if (data.order.status === "paid") {
        const successMessage = `${currentPlanName ?? "VIP 月卡"} 已开通，赠送 AI 点已到账`
        clearPaymentDialogState()
        setSuccess(successMessage)
        await refresh()
        return true
      }

      if (["closed", "failed"].includes(data.order.status)) {
        clearPaymentDialogState()
        setError("会员订单已关闭，请重新发起支付")
        return true
      }
    } catch (err) {
      if (options?.withLoading) {
        setError(err instanceof Error ? err.message : "刷新会员订单状态失败")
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

    setSuccess("支付已提交，会员状态会在微信回调完成后刷新")
  }

  async function onBuy(plan: MembershipPlan) {
    setLoadingId(plan.id)
    setSuccess(null)
    setError(null)

    try {
      const openid = isWechatBrowser() ? await getWechatPayOpenidOrRedirect() : null
      if (isWechatBrowser() && !openid) return

      const orderData = await apiFetch<{
        order: {
          orderNo: string
        }
      }>("/api/membership/orders", {
        method: "POST",
        body: JSON.stringify({
          planId: plan.id,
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
        setCurrentPlanName(plan.name)
        setCurrentAmountFen(paymentData.payment.amountFen)
        setCurrentExpiredAt(paymentData.payment.expiredAt ?? null)
        await invokeWechatJsapiPay(paymentData.payment.payParams)
        await waitForPaidOrder(paymentData.payment.orderNo)
        return
      }

      const paymentData = await apiFetch<{
        payment: {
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
      setCurrentPlanName(plan.name)
      setCurrentAmountFen(paymentData.payment.amountFen)
      setCurrentExpiredAt(paymentData.payment.expiredAt ?? null)
      setPaymentQrDataUrl(qrDataUrl)
      setPaymentDialogOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "发起会员支付失败")
    } finally {
      setLoadingId(null)
    }
  }

  useEffect(() => {
    if (!paymentDialogOpen || !currentOrderNo) return

    const timer = window.setInterval(async () => {
      await checkOrderStatus()
    }, 2000)

    return () => window.clearInterval(timer)
  }, [currentOrderNo, currentPlanName, paymentDialogOpen, refresh])

  const plan = plans[0] ?? null
  const isCurrentTier = user?.vipTier === "vip" || user?.vipTier === "super"
  const giftCredits = plan?.giftCredits ?? VIP_MONTHLY_GIFT_CREDITS

  return (
    <div className="space-y-6 pb-36 md:pb-0">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight md:text-3xl">会员中心</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          当前会员：
          <span className="ml-1 font-medium text-foreground">
            {user?.vipTier === "super"
              ? "超级会员"
              : user?.vipTier === "vip"
                ? "VIP"
                : "免费用户"}
          </span>
          {user?.vipExpireAt ? (
            <span className="ml-2">· 到期时间 {formatDateTime(user.vipExpireAt)}</span>
          ) : null}
        </p>
      </div>

      {success ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <Check className="h-4 w-4 text-foreground/70" />
          <span>{success}</span>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {loadingPlans ? (
        <div className="rounded-xl border border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          正在加载会员套餐…
        </div>
      ) : null}

      {!loadingPlans && plan ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
          <section className="overflow-hidden rounded-2xl border border-foreground bg-card p-6 shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Crown className="h-4 w-4" />
                  {plan.name}
                </div>

                <div className="mt-3 flex items-baseline gap-1">
                  <span className="font-serif text-5xl font-semibold tabular-nums">
                    {formatCurrency(plan.amount)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    / {plan.durationDays} 天
                  </span>
                </div>
              </div>

              <div
                className="pointer-events-none relative h-24 w-24 shrink-0 overflow-hidden rounded-[1.5rem] border border-[#eadcc7] bg-[#fffdf7] shadow-[0_20px_52px_-38px_rgba(44,33,25,0.75)] md:h-32 md:w-32"
                aria-hidden="true"
              >
                <Image
                  src={VIP_MASCOT_IMAGE}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 128px, 96px"
                  className="object-cover"
                />
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-[#eadcc7] bg-[#fff7e8]/70 px-4 py-3">
              <div className="text-sm font-semibold text-[#3b2617]">
                解锁园丁AI机构水印
              </div>
              <p className="mt-1 text-xs leading-5 text-[#7c5f3c]">
                预览和下载图可自动叠加 Logo，适合机构统一使用园丁AI出图。
              </p>
            </div>

            <div className="mt-5 grid gap-3 text-sm">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-foreground/70" />
                赠送 {giftCredits} AI 点，约 {VIP_MONTHLY_GENERATION_COUNT} 次生图
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-foreground/70" />
                解锁机构 Logo 水印，预览和下载可自动叠加水印
              </div>
            </div>

            <p className="mt-4 text-sm text-muted-foreground">{plan.description}</p>

            <Button
              className="mt-6 hidden w-full md:inline-flex"
              disabled={loadingId === plan.id}
              onClick={() => void onBuy(plan)}
            >
              {loadingId === plan.id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  处理中…
                </>
              ) : isCurrentTier ? (
                "续费 VIP"
              ) : wechatBrowser ? (
                "微信内开通 VIP"
              ) : (
                "开通 VIP"
              )}
            </Button>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="text-sm font-medium text-muted-foreground">会员权益</div>
            <dl className="mt-4 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-muted-foreground">有效期</dt>
                <dd className="text-lg font-medium tabular-nums">{plan.durationDays} 天</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-muted-foreground">赠送 AI 点</dt>
                <dd className="text-lg font-medium tabular-nums">{giftCredits} AI 点</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-muted-foreground">约可生图</dt>
                <dd className="text-lg font-medium tabular-nums">
                  {VIP_MONTHLY_GENERATION_COUNT} 次
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-muted-foreground">水印权限</dt>
                <dd className="text-lg font-medium">已包含</dd>
              </div>
            </dl>
          </section>
        </div>
      ) : null}

      {!loadingPlans && plan ? (
        <MobileActionBar
          className="bottom-[4.75rem]"
          meta={
            <span>
              {plan.name} · {formatCurrency(plan.amount)} /{" "}
              {plan.durationDays} 天 · 赠送 {giftCredits} AI 点
            </span>
          }
        >
          <Button
            className="h-11 rounded-full"
            disabled={loadingId === plan.id}
            onClick={() => void onBuy(plan)}
          >
            {loadingId === plan.id ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                处理中…
              </>
            ) : isCurrentTier ? (
              "续费 VIP"
            ) : wechatBrowser ? (
              "微信内开通 VIP"
            ) : (
              "开通 VIP"
            )}
          </Button>
        </MobileActionBar>
      ) : null}

      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>微信扫码开通 VIP</DialogTitle>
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
                  alt="微信扫码开通 VIP"
                  className="h-72 w-72 rounded-xl border border-border"
                />
                <p className="text-center text-sm text-muted-foreground">
                  请使用微信扫一扫完成支付，支付成功后页面会自动刷新会员状态和积分余额。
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
