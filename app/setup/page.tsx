import type { Metadata } from "next"

import { SetupClient } from "@/app/setup/setup-client"

export const metadata: Metadata = {
  title: "首次配置",
  robots: {
    index: false,
    follow: false,
  },
}

export default function SetupPage() {
  return <SetupClient />
}
