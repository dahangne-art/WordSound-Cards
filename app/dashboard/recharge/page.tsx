"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import QRCode from "qrcode"
import { Check, Loader2, QrCode, Sparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import {
  MAX_GENERATION_COST,
  MIN_GENERATION_COST,
} from "@/lib/packages"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { CreditPackage } from "@/types/user"

export default function RechargePage() {
  const { balance, refresh, refreshOrders } = useAuth()
  const enableDevPaymentMock =
    process.env.NEXT_PUBLIC_ENABLE_DEV_PAYMENT_MOCK === "true"

  const [packages, setPackages] = useState<CreditPackage[]>([])
  const [loadingPackages, setLoadingPackages] = useState(true)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState<string | null>(null)
  const [currentOrderNo, setCurrentOrderNo] = useState<string | null>(null)
  const [currentPackageName, setCurrentPackageName] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const data = await apiFetch<{ packages: CreditPackage[] }>("/api/packages")
        setPackages(data.packages)
      } catch (err) {
        setError(err instanceof Error ? err.message : "套餐加载失败")
      } finally {
        setLoadingPackages(false)
      }
    })()
  }, [])

  async function onBuy(pkg: CreditPackage) {
    setLoadingId(pkg.id)
    setSuccess(null)
    setError(null)

    try {
      const orderData = await apiFetch<{
        order: {
          orderNo: string
        }
      }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          packageId: pkg.id,
        }),
      })

      const paymentData = await apiFetch<{
        payment: {
          orderNo: string
          qrCodeUrl: string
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
      setCurrentPackageName(pkg.name)
      setPaymentQrDataUrl(qrDataUrl)
      setPaymentDialogOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "发起支付失败")
    } finally {
      setLoadingId(null)
    }
  }

  useEffect(() => {
    if (!paymentDialogOpen || !currentOrderNo) return

    const timer = window.setInterval(async () => {
      try {
        const data = await apiFetch<{
          order: {
            orderNo: string
            status: string
          }
        }>(`/api/orders/${currentOrderNo}`)

        if (data.order.status === "paid") {
          window.clearInterval(timer)
          setPaymentDialogOpen(false)
          setPaymentQrDataUrl(null)
          setSuccess(`充值成功：${currentPackageName ?? "套餐"} 已到账`)
          await Promise.allSettled([refresh(), refreshOrders()])
          return
        }

        if (["closed", "failed"].includes(data.order.status)) {
          window.clearInterval(timer)
          setPaymentDialogOpen(false)
          setError("订单已关闭，请重新发起支付")
        }
      } catch {
        // ignore polling noise
      }
    }, 2000)

    return () => {
      window.clearInterval(timer)
    }
  }, [currentOrderNo, currentPackageName, paymentDialogOpen, refresh, refreshOrders])

  async function mockCompleteCurrentOrder() {
    if (!currentOrderNo) return

    setError(null)
    try {
      await apiFetch("/api/payments/dev/mock-complete", {
        method: "POST",
        body: JSON.stringify({
          orderNo: currentOrderNo,
        }),
      })

      setPaymentDialogOpen(false)
      setPaymentQrDataUrl(null)
      setSuccess(`模拟到账成功：${currentPackageName ?? "套餐"} 已到账`)
      await Promise.allSettled([refresh(), refreshOrders()])
    } catch (err) {
      setError(err instanceof Error ? err.message : "模拟到账失败")
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          充值 credits
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          插画生成按模型不同消耗 {MIN_GENERATION_COST}-{MAX_GENERATION_COST}{" "}
          credits · 当前余额
          <span className="ml-1 font-medium tabular-nums text-foreground">
            {balance}
          </span>
        </p>
      </div>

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

      <div className="grid gap-4 md:grid-cols-3">
        {(loadingPackages ? [] : packages).map((pkg) => {
          const total = pkg.credits + (pkg.bonus ?? 0)
          const isLoading = loadingId === pkg.id
          return (
            <div
              key={pkg.id}
              className={cn(
                "relative flex flex-col rounded-2xl border bg-card p-6",
                pkg.popular
                  ? "border-foreground shadow-md"
                  : "border-border shadow-sm",
              )}
            >
              {pkg.popular ? (
                <div className="absolute -top-2.5 left-6 flex items-center gap-1 rounded-full bg-foreground px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-background">
                  <Sparkles className="h-3 w-3" />
                  推荐
                </div>
              ) : null}

              <div className="text-sm font-medium text-muted-foreground">
                {pkg.name}
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-serif text-4xl font-semibold tabular-nums">
                  {formatCurrency(pkg.amount)}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-1.5 text-sm">
                <span className="font-medium tabular-nums">{total}</span>
                <span className="text-muted-foreground">credits</span>
                {pkg.bonus ? (
                  <span className="text-xs text-foreground/60">
                    （含赠 {pkg.bonus}）
                  </span>
                ) : null}
              </div>

              <p className="mt-2 text-xs text-muted-foreground">
                {pkg.description}
              </p>

              <Button
                className="mt-5"
                variant={pkg.popular ? "default" : "outline"}
                disabled={isLoading}
                onClick={() => void onBuy(pkg)}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    处理中…
                  </>
                ) : (
                  "立即充值"
                )}
              </Button>
            </div>
          )
        })}
      </div>

      {loadingPackages ? (
        <div className="rounded-xl border border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          正在加载充值套餐…
        </div>
      ) : null}

      <p className="text-xs text-muted-foreground">
        点击充值后将创建真实订单并展示微信扫码二维码，支付成功后余额会自动刷新。
      </p>

      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>微信扫码支付</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              当前订单：{currentOrderNo ?? "-"}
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
                {enableDevPaymentMock ? (
                  <Button variant="outline" onClick={() => void mockCompleteCurrentOrder()}>
                    本地体验：模拟到账
                  </Button>
                ) : null}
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
