"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Crown,
  Gift,
  History,
  LayoutDashboard,
  Receipt,
  Settings2,
  Ticket,
  Wallet,
} from "lucide-react"

import { cn } from "@/lib/utils"

const ITEMS = [
  { href: "/dashboard", label: "概览", icon: LayoutDashboard },
  { href: "/dashboard/membership", label: "会员", icon: Crown },
  { href: "/dashboard/recharge", label: "充值", icon: Wallet },
  { href: "/dashboard/invitation", label: "邀请有礼", icon: Gift },
  { href: "/dashboard/redemption", label: "兑换码", icon: Ticket },
  { href: "/dashboard/history", label: "生成历史", icon: History },
  { href: "/dashboard/recharges", label: "充值记录", icon: Receipt },
  { href: "/dashboard/settings", label: "设置", icon: Settings2 },
] as const

export function DashboardNav() {
  const pathname = usePathname()

  return (
    <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col md:gap-0.5">
      {ITEMS.map((item) => {
        const Icon = item.icon
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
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
