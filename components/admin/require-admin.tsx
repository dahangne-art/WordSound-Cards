"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

import { useAuth } from "@/lib/auth-context"

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { ready, user } = useAuth()

  useEffect(() => {
    if (!ready) return
    if (!user) {
      router.replace("/login?next=/admin")
      return
    }
    if (user.role !== "admin") {
      router.replace("/dashboard")
    }
  }, [ready, router, user])

  if (!ready || !user || user.role !== "admin") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return <>{children}</>
}
