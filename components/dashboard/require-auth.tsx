"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

import { useAuth } from "@/lib/auth-context"

const LOCAL_MODE_COMMERCIAL_ROUTES = [
  "/dashboard/recharge",
  "/dashboard/recharges",
  "/dashboard/membership",
  "/dashboard/invitation",
  "/dashboard/redemption",
]

function isLocalModeCommercialRoute(pathname: string | null) {
  if (!pathname) return false
  return LOCAL_MODE_COMMERCIAL_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  )
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, ready, localMode } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (ready && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/dashboard")}`)
      return
    }

    if (ready && user && localMode && isLocalModeCommercialRoute(pathname)) {
      router.replace("/dashboard")
    }
  }, [localMode, pathname, ready, router, user])

  if (!ready || !user || (localMode && isLocalModeCommercialRoute(pathname))) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return <>{children}</>
}
