"use client"

import { ChevronsLeft, ChevronsRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { PaginationMeta } from "@/types/pagination"

export function PaginationControls({
  pagination,
  disabled = false,
  onPageChange,
}: {
  pagination: PaginationMeta
  disabled?: boolean
  onPageChange: (page: number) => void
}) {
  const canPrev = pagination.hasPrev && !disabled
  const canNext = pagination.hasNext && !disabled

  return (
    <div className="flex flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <div>
        共{" "}
        <span className="font-medium tabular-nums text-foreground">
          {pagination.total}
        </span>{" "}
        条 · 第{" "}
        <span className="font-medium tabular-nums text-foreground">
          {pagination.page}
        </span>{" "}
        /{" "}
        <span className="font-medium tabular-nums text-foreground">
          {pagination.totalPages}
        </span>{" "}
        页
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canPrev}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft className="h-4 w-4" />
          首页
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canPrev}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          上一页
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canNext}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          下一页
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canNext}
          onClick={() => onPageChange(pagination.totalPages)}
        >
          末页
          <ChevronsRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
