"use client"

import { ArrowLeft, ChevronRight, Home } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { LayerDemoNode } from "@/types/layer-demo"

type LayerDemoBreadcrumbProps = {
  nodes: LayerDemoNode[]
  currentNodeId: string | null
  disabled?: boolean
  variant?: "desktop" | "mobile"
  onNavigate: (nodeId: string) => void
}

export function LayerDemoBreadcrumb({
  nodes,
  currentNodeId,
  disabled,
  variant = "desktop",
  onNavigate,
}: LayerDemoBreadcrumbProps) {
  if (!nodes.length) return null
  const rootNode = nodes[0]
  const parentNode = nodes.length > 1 ? nodes[nodes.length - 2] : null
  const visiblePath = nodes.slice(Math.max(0, nodes.length - 2))

  if (variant === "mobile") {
    return (
      <nav className="flex min-h-11 min-w-0 items-center gap-2 overflow-hidden rounded-2xl border border-[#eadcc7] bg-[#fffaf1]/86 px-2 py-2 text-sm shadow-[0_14px_36px_-30px_rgba(44,33,25,0.75)] backdrop-blur">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled || !parentNode}
          onClick={() => parentNode && onNavigate(parentNode.id)}
          className="h-9 shrink-0 rounded-full px-3"
        >
          <ArrowLeft className="h-4 w-4" />
          上一层
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-xs text-muted-foreground">
          {visiblePath.map((node, index) => {
            const current = node.id === currentNodeId
            return (
              <div key={node.id} className="flex min-w-0 items-center gap-1">
                {index > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : null}
                <button
                  type="button"
                  disabled={disabled || current}
                  onClick={() => onNavigate(node.id)}
                  className="min-w-0 truncate rounded-full px-2 py-1 text-left font-medium disabled:text-foreground"
                  title={node.title}
                >
                  {node.id === rootNode.id ? "Root" : node.title}
                </button>
              </div>
            )
          })}
        </div>
      </nav>
    )
  }

  return (
    <nav className="flex min-h-10 flex-wrap items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={disabled || !parentNode}
        onClick={() => parentNode && onNavigate(parentNode.id)}
        className="h-7 px-2"
      >
        <ArrowLeft className="h-4 w-4" />
        上一层
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={disabled || !rootNode || rootNode.id === currentNodeId}
        onClick={() => rootNode && onNavigate(rootNode.id)}
        className="h-7 px-2"
      >
        <Home className="h-4 w-4" />
        回到 Root
      </Button>
      {nodes.map((node, index) => {
        const current = node.id === currentNodeId
        return (
          <div key={node.id} className="flex items-center gap-1">
            {index > 0 ? (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={current ? "secondary" : "ghost"}
              disabled={disabled || current}
              onClick={() => onNavigate(node.id)}
              className="h-7 max-w-44 px-2"
              title={node.title}
            >
              {index === 0 ? <Home className="h-4 w-4" /> : null}
              <span className="truncate">{index === 0 ? "Root" : node.title}</span>
            </Button>
          </div>
        )
      })}
    </nav>
  )
}
