"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { LogOut, Sparkles, Wallet, User as UserIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { useAuth } from "@/lib/auth-context"

export function SiteHeader() {
  const { user, balance, ready, logout } = useAuth()
  const router = useRouter()

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link
          href="/"
          className="flex items-center gap-2 text-foreground hover:opacity-80"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-foreground text-background">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="font-serif text-lg font-semibold tracking-tight">
            EduTool
          </span>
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

          {ready && user ? (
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
                  {user.role === "admin" ? (
                    <DropdownMenuItem asChild>
                      <Link href="/admin">
                        <UserIcon className="mr-2 h-4 w-4" />
                        管理后台
                      </Link>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard/recharge">
                      <Wallet className="mr-2 h-4 w-4" />
                      充值
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      void logout().then(() => {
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
              <Link href="/login">登录</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  )
}
