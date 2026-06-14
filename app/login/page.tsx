import type { Metadata } from "next"
import { redirect } from "next/navigation"

import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import { LoginClient } from "./login-client"

export const metadata: Metadata = {
  title: "登录",
  robots: {
    index: false,
    follow: false,
  },
}

export const dynamic = "force-dynamic"

export default function LoginPage() {
  if (isOpenSourceSingleUserMode()) {
    redirect(isLocalAppConfigured() ? "/" : "/setup")
  }

  return <LoginClient />
}
