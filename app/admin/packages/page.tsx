"use client"

import { useEffect, useState } from "react"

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
import { formatCurrency } from "@/lib/format"

type AdminPackage = {
  id: number
  packageCode: string
  name: string
  priceFen: number
  credits: number
  bonusCredits: number
  description?: string | null
  isPopular: number
  status: string
  sortOrder: number
}

const emptyForm = {
  packageCode: "",
  name: "",
  priceFen: "",
  credits: "",
  bonusCredits: "0",
  description: "",
  sortOrder: "0",
}

export default function AdminPackagesPage() {
  const [packages, setPackages] = useState<AdminPackage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)

  async function loadPackages() {
    setLoading(true)
    setError(null)
    try {
      const data = await apiFetch<{ packages: AdminPackage[] }>("/api/admin/packages")
      setPackages(data.packages)
    } catch (err) {
      setError(err instanceof Error ? err.message : "套餐加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadPackages()
  }, [])

  async function createNewPackage() {
    await apiFetch("/api/admin/packages", {
      method: "POST",
      body: JSON.stringify({
        packageCode: form.packageCode,
        name: form.name,
        priceFen: Number(form.priceFen),
        credits: Number(form.credits),
        bonusCredits: Number(form.bonusCredits),
        description: form.description,
        sortOrder: Number(form.sortOrder),
      }),
    })
    setForm(emptyForm)
    await loadPackages()
  }

  async function togglePackageStatus(item: AdminPackage) {
    await apiFetch(`/api/admin/packages/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({
        status: item.status === "active" ? "inactive" : "active",
      }),
    })
    await loadPackages()
  }

  async function togglePopular(item: AdminPackage) {
    await apiFetch(`/api/admin/packages/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({
        isPopular: !item.isPopular,
      }),
    })
    await loadPackages()
  }

  async function editPackage(item: AdminPackage) {
    const priceFen = window.prompt("请输入价格（分）", String(item.priceFen))
    if (!priceFen) return
    const credits = window.prompt("请输入积分", String(item.credits))
    if (!credits) return
    const bonusCredits = window.prompt("请输入赠送积分", String(item.bonusCredits))
    if (!bonusCredits) return
    const sortOrder = window.prompt("请输入排序值", String(item.sortOrder))
    if (!sortOrder) return
    const description = window.prompt("请输入描述", item.description || "") ?? ""

    await apiFetch(`/api/admin/packages/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({
        priceFen: Number(priceFen),
        credits: Number(credits),
        bonusCredits: Number(bonusCredits),
        sortOrder: Number(sortOrder),
        description,
      }),
    })

    await loadPackages()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          套餐管理
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          维护历史固定充值套餐与后续活动包；当前前台默认使用自定义积分充值。
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-4 text-sm font-medium">新增套餐</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Input
            placeholder="套餐编码"
            value={form.packageCode}
            onChange={(e) => setForm((prev) => ({ ...prev, packageCode: e.target.value }))}
          />
          <Input
            placeholder="套餐名称"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
          <Input
            placeholder="价格（分）"
            value={form.priceFen}
            onChange={(e) => setForm((prev) => ({ ...prev, priceFen: e.target.value }))}
          />
          <Input
            placeholder="积分"
            value={form.credits}
            onChange={(e) => setForm((prev) => ({ ...prev, credits: e.target.value }))}
          />
          <Input
            placeholder="赠送积分"
            value={form.bonusCredits}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, bonusCredits: e.target.value }))
            }
          />
          <Input
            placeholder="描述"
            value={form.description}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, description: e.target.value }))
            }
          />
          <Input
            placeholder="排序"
            value={form.sortOrder}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, sortOrder: e.target.value }))
            }
          />
        </div>
        <Button className="mt-4" onClick={() => void createNewPackage()}>
          新增套餐
        </Button>
      </div>

      {loading ? <div className="text-sm text-muted-foreground">正在加载套餐…</div> : null}
      {error ? <div className="text-sm text-destructive">{error}</div> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>编码</TableHead>
              <TableHead>名称</TableHead>
              <TableHead>价格</TableHead>
              <TableHead>积分</TableHead>
              <TableHead>赠送</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>推荐</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {packages.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-mono text-xs">{item.packageCode}</TableCell>
                <TableCell>{item.name}</TableCell>
                <TableCell>{formatCurrency(item.priceFen / 100)}</TableCell>
                <TableCell className="tabular-nums">{item.credits}</TableCell>
                <TableCell className="tabular-nums">{item.bonusCredits}</TableCell>
                <TableCell>{item.status}</TableCell>
                <TableCell>{item.isPopular ? "是" : "否"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void editPackage(item)}
                    >
                      编辑
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void togglePopular(item)}
                    >
                      切换推荐
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void togglePackageStatus(item)}
                    >
                      {item.status === "active" ? "下架" : "上架"}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
