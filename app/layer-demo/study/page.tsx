import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { LayerDemoStudyPage } from "@/components/layer-demo/layer-demo-study-page"
import { prepareLayerDemoShowcaseData } from "@/components/layer-demo/layer-demo-showcase-session"
import { requireLayerDemoSessionOwner } from "@/src/server/services/layer-demo-auth-service"
import { readLayerDemoSession } from "@/src/server/services/layer-demo-session-service"
import { readLayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "互动英语图解书学习页",
  description: "在图解书学习页中点击图片标签和单词列表，播放英语发音并继续深入细节页。",
  alternates: {
    canonical: "/layer-demo/study",
  },
}

type LayerDemoStudySearchParams = {
  sessionId?: string
  nodeId?: string
  sample?: string
}

function readParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value.trim() : ""
}

export default async function LayerDemoStudyRoute({
  searchParams,
}: {
  searchParams?: Promise<LayerDemoStudySearchParams>
}) {
  const params = await searchParams
  const sample = readParam(params?.sample)
  const sessionId = readParam(params?.sessionId)
  const nodeId = readParam(params?.nodeId)

  if (sample === "security-tray") {
    const showcaseData = prepareLayerDemoShowcaseData(
      await readLayerDemoShowcaseData(),
    )
    const initialNodeId = nodeId || showcaseData.session.rootNodeId
    if (!showcaseData.session.nodes[initialNodeId]) {
      redirect("/layer-demo")
    }
    return (
      <LayerDemoStudyPage
        session={showcaseData.session}
        initialNodeId={initialNodeId}
        isShowcase
      />
    )
  }

  if (!sessionId || !nodeId) {
    redirect("/layer-demo")
  }

  const { ownedSession } = await requireLayerDemoSessionOwner(sessionId)
  if (!ownedSession) {
    redirect("/layer-demo")
  }

  const session = await readLayerDemoSession(sessionId)
  if (!session.nodes[nodeId]) {
    redirect(`/layer-demo?sessionId=${encodeURIComponent(sessionId)}`)
  }

  return <LayerDemoStudyPage session={session} initialNodeId={nodeId} />
}
