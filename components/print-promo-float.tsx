"use client"

import Image from "next/image"
import { Printer } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

const PRINT_PROMO_IMAGE = "/promos/xiaohou-print-promo.jpg"

export function PrintPromoFloat() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="group fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] right-4 z-40 inline-flex items-center gap-2 rounded-full border border-[#ffd27a] bg-[#fff6d8]/95 px-3.5 py-2.5 text-sm font-semibold text-[#8b2f09] shadow-[0_18px_40px_-24px_rgba(234,88,12,0.85)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-[#ffad32] hover:bg-[#fff0bf] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f97316] focus-visible:ring-offset-2 md:bottom-6 md:right-5 md:px-4 md:py-3"
          aria-label="查看打印低至5分一张优惠"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-white shadow-[0_12px_26px_-16px_rgba(249,115,22,0.9)] transition group-hover:scale-105">
            <Printer className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="leading-tight">
            打印低至
            <span className="px-0.5 text-base text-[#ef4444]">5分</span>
            /张
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="max-h-[90dvh] max-w-[calc(100vw-1.5rem)] overflow-hidden border-[#ffd27a] bg-[#fff7df] p-0 shadow-[0_28px_90px_-42px_rgba(124,45,18,0.85)] sm:max-w-[26rem]">
        <DialogHeader className="sr-only">
          <DialogTitle>小猴云印打印优惠</DialogTitle>
          <DialogDescription>
            查看打印低至5分一张、新用户打印优惠和扫码领取优惠信息。
          </DialogDescription>
        </DialogHeader>

        <div className="relative flex max-h-[90dvh] items-center justify-center p-2.5">
          <div className="relative overflow-hidden rounded-[1.1rem] border border-white/80 bg-white shadow-[0_18px_55px_-34px_rgba(124,45,18,0.7)]">
            <Image
              src={PRINT_PROMO_IMAGE}
              alt="小猴云印资料打印优惠海报"
              width={720}
              height={1280}
              sizes="(max-width: 640px) calc(100vw - 24px), 416px"
              className="h-auto max-h-[calc(90dvh-1.25rem)] w-auto max-w-full object-contain"
              priority={false}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
