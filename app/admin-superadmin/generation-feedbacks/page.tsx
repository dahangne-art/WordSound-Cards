import type { Metadata } from "next"

import { SuperadminGenerationFeedbacks } from "@/components/admin-superadmin/generation-feedbacks"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "图片反馈管理",
  robots: {
    index: false,
    follow: false,
  },
}

export default function SuperadminGenerationFeedbacksPage() {
  return <SuperadminGenerationFeedbacks />
}
