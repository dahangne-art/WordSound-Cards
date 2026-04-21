"use client"

import { useEffect, useState } from "react"
import Image from "next/image"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"

type AdminGeneration = {
  id: string
  generationNo: string
  userId: string
  email?: string
  topic: string
  style: string
  provider?: string
  imageUrl: string | null
  cost: number
  status: string
  errorMessage?: string | null
  createdAt: string
}

export default function AdminGenerationsPage() {
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState("")
  const [generations, setGenerations] = useState<AdminGeneration[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadGenerations() {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (email.trim()) params.set("email", email.trim())
      if (status.trim()) params.set("status", status.trim())
      const data = await apiFetch<{ generations: AdminGeneration[] }>(
        `/api/admin/generations${params.toString() ? `?${params.toString()}` : ""}`,
      )
      setGenerations(data.generations)
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成记录加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadGenerations()
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          生成记录
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看用户生成内容、图片预览、状态和失败原因。
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="用户邮箱"
        />
        <Input
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="状态，如 success"
        />
        <Button onClick={() => void loadGenerations()}>筛选</Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载生成记录…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>预览</TableHead>
              <TableHead>用户</TableHead>
              <TableHead>主题</TableHead>
              <TableHead>风格</TableHead>
              <TableHead>模型</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>消耗</TableHead>
              <TableHead>时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {generations.map((record) => (
              <TableRow key={record.id}>
                <TableCell>
                  <div className="relative h-12 w-16 overflow-hidden rounded-md border border-border bg-secondary">
                    {record.imageUrl ? (
                      <Image
                        src={record.imageUrl}
                        alt={record.topic}
                        fill
                        unoptimized
                        className="object-cover"
                        sizes="64px"
                      />
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>{record.email || record.userId}</TableCell>
                <TableCell>
                  <div className="font-medium">{record.topic}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {record.errorMessage || "-"}
                  </div>
                </TableCell>
                <TableCell>{record.style}</TableCell>
                <TableCell>{record.provider || "-"}</TableCell>
                <TableCell>{record.status}</TableCell>
                <TableCell className="tabular-nums">{record.cost}</TableCell>
                <TableCell>{formatDateTime(record.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
