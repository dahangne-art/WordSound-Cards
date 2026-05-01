"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowLeft,
  Crown,
  History,
  Home,
  LayoutDashboard,
  Loader2,
  Settings2,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { BrandLockup } from "@/components/brand"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { cn } from "@/lib/utils"

type MobileHeaderProps = {
  title?: string
  subtitle?: string
  backHref?: string
  homeHref?: string
  loginHref?: string
  showBrand?: boolean
  right?: React.ReactNode
  className?: string
}

type MobilePageProps = {
  children: React.ReactNode
  className?: string
  contentClassName?: string
  withBottomNav?: boolean
  withActionBar?: boolean
  variant?: "default" | "paper" | "plain"
}

type MobileActionBarProps = {
  children?: React.ReactNode
  className?: string
  meta?: React.ReactNode
}

type MobileEmptyStateProps = {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

const DASHBOARD_NAV_ITEMS: Array<{
  href: string
  label: string
  icon: LucideIcon
}> = [
  { href: "/", label: "生成", icon: Home },
  { href: "/dashboard", label: "概览", icon: LayoutDashboard },
  { href: "/dashboard/history", label: "历史", icon: History },
  { href: "/dashboard/recharge", label: "充值", icon: Wallet },
  { href: "/dashboard/settings", label: "设置", icon: Settings2 },
]

export function MobilePage({
  children,
  className,
  contentClassName,
  withBottomNav,
  withActionBar,
  variant = "default",
}: MobilePageProps) {
  return (
    <div
      className={cn(
        "min-h-screen overflow-x-hidden md:hidden",
        variant === "paper"
          ? "bg-[#faf7ef] text-[#211c16]"
          : variant === "plain"
            ? "bg-background text-foreground"
            : "bg-[linear-gradient(180deg,#fffaf1_0%,#faf8f4_38%,#f5f1ea_100%)] text-foreground",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto w-full max-w-[32rem] px-4 pt-4",
          withBottomNav ? "pb-28" : "pb-8",
          withActionBar ? "pb-32" : "",
          contentClassName,
        )}
      >
        {children}
      </div>
    </div>
  )
}

export function MobileHeader({
  title,
  subtitle,
  backHref,
  homeHref = "/",
  loginHref = "/login",
  showBrand,
  right,
  className,
}: MobileHeaderProps) {
  const { user, balance, ready } = useAuth()

  const fallbackRight = user ? (
    <Link
      href="/dashboard/recharge"
      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#e7d8bd] bg-white/78 px-3 text-xs font-medium text-[#2c2119] shadow-[0_12px_32px_-24px_rgba(44,33,25,0.8)]"
    >
      <Wallet className="h-3.5 w-3.5 text-[#b85f17]" />
      <span className="tabular-nums">{balance}</span>
    </Link>
  ) : ready ? (
    <Button size="sm" className="h-10 rounded-full px-4" asChild>
      <Link href={loginHref}>登录</Link>
    </Button>
  ) : (
    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card">
      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
    </span>
  )

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b border-[#eadcc7]/80 bg-[#fffaf1]/92 px-4 py-3 shadow-[0_12px_36px_-32px_rgba(44,33,25,0.65)] backdrop-blur-xl md:hidden",
        className,
      )}
    >
      <div className="mx-auto flex min-h-12 w-full max-w-[32rem] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {backHref ? (
            <Link
              href={backHref}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#eadcc7] bg-white/76 text-[#2c2119]"
              aria-label="返回"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          ) : null}

          {showBrand ? (
            <Link href={homeHref} className="min-w-0 rounded-[1.35rem]">
              <BrandLockup
                variant="mascot"
                markClassName="h-8 w-8 rounded-[0.7rem]"
                titleClassName="text-base"
                captionClassName="hidden"
                className="gap-2"
              />
            </Link>
          ) : (
            <div className="min-w-0">
              <div className="truncate text-base font-semibold tracking-tight">
                {title}
              </div>
              {subtitle ? (
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {subtitle}
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {right ?? fallbackRight}
          {user && !right ? (
            <Link href="/dashboard/settings" aria-label="账户设置">
              <Avatar className="h-10 w-10 border border-[#eadcc7] bg-white">
                <AvatarFallback className="bg-[#1c1917] text-xs text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  )
}

export function MobileBottomNav({ className }: { className?: string }) {
  const pathname = usePathname()

  return (
    <nav
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-[#eadcc7] bg-[#fffaf1]/94 px-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2 shadow-[0_-18px_48px_-36px_rgba(44,33,25,0.75)] backdrop-blur-xl md:hidden",
        className,
      )}
      aria-label="移动端主导航"
    >
      <div className="mx-auto grid max-w-[32rem] grid-cols-5 gap-1">
        {DASHBOARD_NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active =
            item.href === "/"
              ? pathname === "/"
              : item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href)

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-medium transition",
                active
                  ? "bg-[#1c1917] text-white shadow-[0_12px_28px_-22px_rgba(28,25,23,0.8)]"
                  : "text-[#74675a] hover:bg-white/72 hover:text-[#1c1917]",
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

export function MobileActionBar({
  children,
  className,
  meta,
}: MobileActionBarProps) {
  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 border-t border-[#eadcc7] bg-[#fffaf1]/95 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 shadow-[0_-18px_48px_-36px_rgba(44,33,25,0.8)] backdrop-blur-xl md:hidden",
        className,
      )}
    >
      <div className="mx-auto max-w-[32rem]">
        {meta ? (
          <div className="mb-2 text-center text-xs leading-5 text-[#74675a]">
            {meta}
          </div>
        ) : null}
        <div className="grid gap-2">{children}</div>
      </div>
    </div>
  )
}

export function MobileEmptyState({
  icon,
  title,
  description,
  action,
  className,
}: MobileEmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-[1.35rem] border border-dashed border-[#dfd0b8] bg-white/66 px-5 py-9 text-center shadow-[0_18px_48px_-38px_rgba(44,33,25,0.55)]",
        className,
      )}
    >
      {icon ? (
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#eadcc7] bg-[#fff7e8] text-[#9f4e12]">
          {icon}
        </div>
      ) : null}
      <div className="text-sm font-semibold text-[#1c1917]">{title}</div>
      {description ? (
        <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-[#74675a]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function MobileStatusPill({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode
  tone?: "neutral" | "success" | "warning" | "danger" | "dark"
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        tone === "success" &&
          "border-[#9fc9ba] bg-[#edf8f3] text-[#0f766e]",
        tone === "warning" &&
          "border-[#f0cf91] bg-[#fff7e8] text-[#9f4e12]",
        tone === "danger" &&
          "border-destructive/25 bg-destructive/10 text-destructive",
        tone === "dark" && "border-[#1c1917] bg-[#1c1917] text-white",
        tone === "neutral" &&
          "border-[#eadcc7] bg-white/72 text-[#74675a]",
        className,
      )}
    >
      {children}
    </span>
  )
}
