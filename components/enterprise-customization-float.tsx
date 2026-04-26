"use client"

import Link from "next/link"
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Layers3,
  Palette,
  School,
  Sparkles,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

const featureItems = [
  {
    icon: Building2,
    title: "专属首页",
    description: "可按机构品牌配置 Logo、主色、入口文案与默认生图场景。",
  },
  {
    icon: Layers3,
    title: "批量素材",
    description: "一次生成整套课程词卡，适合教研组统一备课和复用。",
  },
  {
    icon: BadgeCheck,
    title: "机构水印",
    description: "导出图可自动叠加机构标识，减少二次处理成本。",
  },
]

const deliveryItems = ["独立机构入口", "统一模板风格", "批量生图工作流", "Logo 水印配置"]

function EnterprisePortalArtwork({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[1.35rem] border border-[#e6d8bf] bg-[#fff8e8] p-4 shadow-[0_24px_70px_-38px_rgba(92,64,33,0.65)]",
        className,
      )}
    >
      <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#f4a83a]/25 blur-2xl" />
      <div className="absolute -bottom-12 left-8 h-28 w-28 rounded-full bg-[#0f766e]/18 blur-2xl" />

      <div className="relative rounded-2xl border border-[#2f281f]/10 bg-white/86 p-3 shadow-[0_18px_50px_-34px_rgba(28,25,23,0.8)]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1c1917] text-white">
              <School className="h-4 w-4" />
            </div>
            <div>
              <div className="h-2.5 w-20 rounded-full bg-[#1c1917]" />
              <div className="mt-1.5 h-1.5 w-12 rounded-full bg-[#d7cab6]" />
            </div>
          </div>
          <div className="rounded-full border border-[#0f766e]/20 bg-[#e9f7f2] px-2.5 py-1 text-[10px] font-medium text-[#0f766e]">
            专属入口
          </div>
        </div>

        <div className="grid grid-cols-[1.2fr_0.8fr] gap-3">
          <div className="space-y-2 rounded-2xl bg-[#fbf1dc] p-3">
            <div className="h-2 w-28 rounded-full bg-[#ea580c]" />
            <div className="h-2 w-20 rounded-full bg-[#d4bd9a]" />
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="aspect-[4/3] rounded-xl border border-white/80 bg-white p-2 shadow-sm"
                >
                  <div
                    className={cn(
                      "mb-2 h-9 rounded-lg",
                      item === 0 && "bg-[#f8c77b]",
                      item === 1 && "bg-[#a8d7cf]",
                      item === 2 && "bg-[#f2ded2]",
                      item === 3 && "bg-[#cad8a8]",
                    )}
                  />
                  <div className="h-1.5 w-10 rounded-full bg-[#c7bca8]" />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="rounded-2xl bg-[#1c1917] p-3 text-white shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <Sparkles className="h-4 w-4 text-[#facc15]" />
                <div className="h-1.5 w-8 rounded-full bg-white/30" />
              </div>
              <div className="h-2 w-16 rounded-full bg-white" />
              <div className="mt-2 h-1.5 w-20 rounded-full bg-white/35" />
              <div className="mt-4 h-7 rounded-full bg-[#ea580c]" />
            </div>
            <div className="rounded-2xl border border-[#0f766e]/15 bg-[#e9f7f2] p-3">
              <Palette className="mb-2 h-4 w-4 text-[#0f766e]" />
              <div className="flex gap-1.5">
                {["#ea580c", "#0f766e", "#1c1917", "#f5d08d"].map((color) => (
                  <span
                    key={color}
                    className="h-5 w-5 rounded-full border border-white shadow-sm"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function TriggerCard() {
  return (
    <span className="group fixed right-4 top-28 z-10 hidden w-56 cursor-pointer text-left min-[1400px]:block">
      <span className="pointer-events-none absolute -inset-1 rounded-[1.55rem] bg-[linear-gradient(135deg,#f59e0b4d,#0f766e33,#1c19171a)] opacity-70 blur-md transition-opacity group-hover:opacity-100" />
      <span className="relative block overflow-hidden rounded-[1.25rem] border border-[#eadcc7] bg-[#fffaf1]/94 p-3.5 shadow-[0_18px_55px_-36px_rgba(28,25,23,0.75)] backdrop-blur-xl transition duration-200 group-hover:-translate-y-0.5 group-hover:border-[#ea580c]/45">
        <span className="mb-2.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0f766e]/18 bg-[#e9f7f2] px-2 py-0.5 text-[10px] font-medium text-[#0f766e]">
            <Building2 className="h-3.5 w-3.5" />
            B 端定制
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1917] text-white transition-transform group-hover:translate-x-0.5">
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </span>
        <span className="block text-base font-semibold leading-tight text-[#1c1917]">
          给机构做一个专属首页
        </span>
        <span className="mt-1.5 block text-[11px] leading-4 text-[#74675a]">
          Logo、水印、批量词卡，打包成学校自己的素材入口。
        </span>
        <span className="mt-3 block rounded-2xl border border-[#eadcc7] bg-white/72 p-2.5">
          <span className="flex items-center justify-between text-[10px] text-[#8a7b6b]">
            <span>机构转化入口</span>
            <span className="font-mono text-[#ea580c]">Ready</span>
          </span>
          <span className="mt-2 grid grid-cols-3 gap-1.5">
            <span className="h-6 rounded-lg bg-[#f4bf74]" />
            <span className="h-6 rounded-lg bg-[#9fd3ca]" />
            <span className="h-6 rounded-lg bg-[#e7dcc8]" />
          </span>
        </span>
      </span>
    </span>
  )
}

export function EnterpriseCustomizationFloat() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" aria-label="查看机构定制首页方案">
          <TriggerCard />
        </button>
      </SheetTrigger>

      <SheetContent
        side="right"
        className="w-[92vw] overflow-y-auto border-[#dfd0b8] bg-[#fffaf1] p-0 sm:max-w-[30rem]"
      >
        <SheetHeader className="border-b border-[#eadcc7] px-5 pb-4 pt-6 text-left">
          <div className="mb-3 inline-flex w-fit items-center gap-1.5 rounded-full border border-[#0f766e]/18 bg-[#e9f7f2] px-3 py-1 text-xs font-medium text-[#0f766e]">
            <Sparkles className="h-3.5 w-3.5" />
            面向学校、培训机构、教研团队
          </div>
          <SheetTitle className="pr-9 text-2xl leading-tight text-[#1c1917]">
            把首页变成机构自己的词卡生成入口
          </SheetTitle>
          <SheetDescription className="max-w-sm text-[#74675a]">
            适合需要统一品牌、统一素材风格、批量备课产出的 B 端客户。
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-5 py-5">
          <EnterprisePortalArtwork />

          <div className="grid grid-cols-3 gap-2">
            {[
              ["2天", "定制交付"],
              ["20+", "批量主题"],
              ["VIP", "机构水印"],
            ].map(([value, label]) => (
              <div
                key={label}
                className="rounded-2xl border border-[#eadcc7] bg-white/68 px-3 py-3 text-center"
              >
                <div className="font-serif text-xl font-semibold text-[#1c1917]">
                  {value}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8a7b6b]">{label}</div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {featureItems.map((item) => (
              <div
                key={item.title}
                className="flex gap-3 rounded-2xl border border-[#eadcc7] bg-white/72 p-3"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1c1917] text-white">
                  <item.icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#1c1917]">
                    {item.title}
                  </div>
                  <div className="mt-1 text-xs leading-5 text-[#74675a]">
                    {item.description}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#eadcc7] bg-[#1c1917] p-4 text-white">
            <div className="text-sm font-semibold">可定制内容</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {deliveryItems.map((item) => (
                <div
                  key={item}
                  className="rounded-xl border border-white/10 bg-white/[0.08] px-3 py-2 text-xs text-white/80"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-2 pb-2">
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-full border-[#d9c9af] bg-white/70"
            >
              <Link href="/dashboard/settings">
                先配置机构水印
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
