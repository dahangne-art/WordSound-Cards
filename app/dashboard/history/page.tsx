"use client"

import Link from "next/link"
import Image from "next/image"
import { CheckCircle2, ImageIcon, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/lib/auth-context"
import { formatDateTime } from "@/lib/format"
import { getImageProviderLabel } from "@/lib/packages"

export default function HistoryPage() {
  const { generations } = useAuth()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          生成历史
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          共 {generations.length} 条记录
        </p>
      </div>

      {generations.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
          <ImageIcon className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            你还没有生成过任何教学插画
          </p>
          <Button size="sm" variant="outline" asChild>
            <Link href="/">去生成第一张</Link>
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">预览</TableHead>
                <TableHead>主题</TableHead>
                <TableHead className="hidden md:table-cell">风格</TableHead>
                <TableHead className="hidden md:table-cell">时间</TableHead>
                <TableHead className="text-right">消耗</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {generations.map((g) => (
                <TableRow key={g.id}>
                  <TableCell>
                    <div className="relative h-12 w-16 overflow-hidden rounded-md border border-border bg-secondary">
                      {g.imageUrl ? (
                        <Image
                          src={g.imageUrl || "/placeholder.svg"}
                          alt={g.topic}
                          fill
                          unoptimized
                          className="object-cover"
                          sizes="64px"
                        />
                      ) : (
                        <div className="grid h-full place-items-center">
                          <ImageIcon className="h-4 w-4 text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {g.status === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-foreground/60" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                      )}
                      <span className="truncate font-medium">{g.topic}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground md:hidden">
                      {formatDateTime(g.createdAt)} ·{" "}
                      {getImageProviderLabel(g.provider)} · {g.style}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {getImageProviderLabel(g.provider)} · {g.style}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {formatDateTime(g.createdAt)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    -{g.cost}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
