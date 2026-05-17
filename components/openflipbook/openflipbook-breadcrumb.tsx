"use client"

import { LayerDemoBreadcrumb } from "@/components/layer-demo/layer-demo-breadcrumb"
import type { OpenFlipbookNode } from "@/types/openflipbook"

type OpenFlipbookBreadcrumbProps = {
  nodes: OpenFlipbookNode[]
  currentNodeId: string | null
  disabled?: boolean
  onNavigate: (nodeId: string) => void
}

export function OpenFlipbookBreadcrumb(props: OpenFlipbookBreadcrumbProps) {
  return <LayerDemoBreadcrumb {...props} />
}
