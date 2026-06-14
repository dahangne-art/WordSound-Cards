"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Blocks,
  CreditCard,
  Gift,
  Images,
  LayoutDashboard,
  Megaphone,
  Receipt,
  Ticket,
  Users,
  WandSparkles,
} from "lucide-react"

import { cn } from "@/lib/utils"

const ITEMS = [
  { href: "/admin", label: "概览", icon: LayoutDashboard },
  { href: "/admin/users", label: "用户", icon: Users },
  { href: "/admin/announcements", label: "公告", icon: Megaphone },
  { href: "/admin/orders", label: "订单", icon: CreditCard },
  { href: "/admin/ledger", label: "账本", icon: Receipt },
  { href: "/admin/generations", label: "生成记录", icon: WandSparkles },
  { href: "/admin/prompt-gallery", label: "提示词图库", icon: Images },
  { href: "/admin/packages", label: "套餐", icon: Blocks },
  { href: "/admin/invitation-codes", label: "邀请码", icon: Gift },
  { href: "/admin/redemption-codes", label: "兑换码", icon: Ticket },
] as const

export function AdminNav() {
  const pathname = usePathname()

  return (
    <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col md:gap-0.5">
      {ITEMS.map((item) => {
        const Icon = item.icon
        const active =
          item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href)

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
