"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  History,
  LogOut,
  Settings2,
  Stamp,
  User as UserIcon,
  Wallet,
} from "lucide-react"

import { BrandLockup } from "@/components/brand"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { useOptionalAuth } from "@/lib/auth-context"

export function SiteHeader({
  loginHref = "/login",
  brandVariant = "classic",
}: {
  loginHref?: string
  brandVariant?: "classic" | "mascot"
} = {}) {
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const balance = auth?.balance ?? 0
  const ready = auth?.ready ?? false
  const logout = auth?.logout
  const router = useRouter()

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link
          href="/"
          className={cn(
            "transition duration-200 hover:-translate-y-0.5",
            brandVariant === "mascot"
              ? "inline-flex h-10 items-center rounded-full border border-[#cdeaf6] bg-white/86 px-2.5 text-foreground shadow-[0_10px_24px_-22px_rgba(14,116,144,0.82)] backdrop-blur hover:border-[#8bd8ff] hover:bg-white"
              : "rounded-3xl border border-border/80 bg-card/90 px-3 py-2 text-foreground shadow-[0_14px_30px_-24px_rgba(44,33,25,0.8)] hover:border-[#f59e0b]/45",
          )}
        >
          <BrandLockup
            variant={brandVariant}
            caption={brandVariant === "mascot" ? undefined : "Word Card Studio"}
            markClassName={brandVariant === "mascot" ? "h-8 w-8" : "h-10 w-10"}
            titleClassName={
              brandVariant === "mascot"
                ? "text-[1.08rem]"
                : "text-lg sm:text-[1.15rem]"
            }
            captionClassName="hidden sm:block"
          />
        </Link>

        <div className="flex items-center gap-3">
          <a
            href="https://youmanlu.com"
            target="_blank"
            rel="noreferrer"
            className="hidden text-xs text-muted-foreground hover:text-foreground sm:block"
          >
            Powered by Youmanlu
          </a>

          {user ? (
            <>
              <Link
                href="/dashboard/recharge"
                className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground transition-colors hover:border-foreground/30 sm:flex"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span className="tabular-nums">{balance}</span>
                <span className="text-muted-foreground">credits</span>
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-full border border-border bg-card px-2 py-1 text-sm hover:border-foreground/30">
                    <Avatar className="h-6 w-6">
                      <AvatarFallback className="bg-foreground text-xs text-background">
                        {user.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden pr-1 text-xs sm:inline">
                      {user.name}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{user.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {user.email}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard">
                      <UserIcon className="mr-2 h-4 w-4" />
                      控制台
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard/history">
                      <History className="mr-2 h-4 w-4" />
                      生成历史
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard/settings?tab=watermark">
                      <Stamp className="mr-2 h-4 w-4" />
                      我的水印
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard/settings">
                      <Settings2 className="mr-2 h-4 w-4" />
                      设置
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard/recharge">
                      <Wallet className="mr-2 h-4 w-4" />
                      充值
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      void logout?.().then(() => {
                        router.push("/")
                      })
                    }}
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    退出登录
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : ready ? (
            <Button size="sm" asChild>
              <Link href={loginHref}>登录</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  )
}
