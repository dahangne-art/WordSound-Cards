"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import {
  Crown,
  Gift,
  History,
  LayoutDashboard,
  Receipt,
  Settings2,
  Stamp,
  Ticket,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { useAuth } from "@/lib/auth-context"
import { cn } from "@/lib/utils"

type DashboardNavItem = {
  href: string
  label: string
  icon: LucideIcon
  commercial?: boolean
  localOnly?: boolean
}

const ITEMS: DashboardNavItem[] = [
  { href: "/dashboard", label: "概览", icon: LayoutDashboard },
  { href: "/dashboard/membership", label: "会员", icon: Crown, commercial: true },
  { href: "/dashboard/recharge", label: "充值", icon: Wallet, commercial: true },
  { href: "/dashboard/invitation", label: "邀请有礼", icon: Gift, commercial: true },
  { href: "/dashboard/redemption", label: "兑换码", icon: Ticket, commercial: true },
  { href: "/dashboard/history", label: "生成历史", icon: History },
  { href: "/dashboard/recharges", label: "充值记录", icon: Receipt, commercial: true },
  { href: "/dashboard/settings", label: "设置", icon: Settings2 },
  { href: "/setup", label: "模型配置", icon: Settings2, localOnly: true },
  {
    href: "/dashboard/settings?tab=watermark",
    label: "机构水印",
    icon: Stamp,
  },
]

export function DashboardNav() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const settingsTab = searchParams.get("tab")
  const { localMode } = useAuth()
  const items = ITEMS.filter((item) =>
    localMode ? !item.commercial : !item.localOnly,
  )

  return (
    <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col md:gap-0.5">
      {items.map((item) => {
        const Icon = item.icon
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : item.href === "/dashboard/settings"
              ? pathname === "/dashboard/settings" && settingsTab !== "watermark"
              : item.href === "/dashboard/settings?tab=watermark"
                ? pathname === "/dashboard/settings" && settingsTab === "watermark"
                : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
