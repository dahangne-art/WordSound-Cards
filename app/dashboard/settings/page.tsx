"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  Building2,
  ImagePlus,
  Loader2,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/lib/auth-context"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"

function hasActiveVip(user: { vipTier: string; vipExpireAt?: string | null }) {
  if (user.vipTier !== "vip" && user.vipTier !== "super") return false
  if (!user.vipExpireAt) return false
  return new Date(user.vipExpireAt).getTime() > Date.now()
}

export default function DashboardSettingsPage() {
  const { user, ready, refresh } = useAuth()
  const searchParams = useSearchParams()
  const [tab, setTab] = useState(
    searchParams.get("tab") === "watermark" ? "watermark" : "account",
  )
  const [institutionName, setInstitutionName] = useState("")
  const [enabled, setEnabled] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!user) return
    setInstitutionName(user.watermark.institutionName)
    setEnabled(hasActiveVip(user) && user.watermark.enabled)
  }, [
    user?.id,
    user?.vipTier,
    user?.vipExpireAt,
    user?.watermark.enabled,
    user?.watermark.institutionName,
  ])

  useEffect(() => {
    setTab(searchParams.get("tab") === "watermark" ? "watermark" : "account")
  }, [searchParams])

  async function handleSave() {
    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      await apiFetch("/api/me/settings/watermark", {
        method: "PUT",
        body: JSON.stringify({
          institutionName,
          enabled,
        }),
      })
      await refresh()
      setSuccess("机构水印设置已保存")
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败，请重试")
    } finally {
      setSaving(false)
    }
  }

  async function uploadLogoFile(file: File) {
    setUploading(true)
    setUploadingFileName(file.name)
    setError(null)
    setSuccess(null)

    try {
      const formData = new FormData()
      formData.append("file", file)

      const response = await fetch("/api/me/settings/watermark/logo", {
        method: "POST",
        body: formData,
      })
      const data = (await response.json().catch(() => null)) as
        | { success?: boolean; message?: string }
        | null

      if (!response.ok || (data && data.success === false)) {
        throw new Error(data?.message || `上传失败 (${response.status})`)
      }

      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }

      await refresh()
      setSuccess("机构 Logo 已上传")
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败，请重试")
    } finally {
      setUploading(false)
      setUploadingFileName(null)
    }
  }

  function handleUploadClick() {
    if (uploading) return

    setError(null)
    setSuccess(null)

    if (fileInputRef.current) {
      fileInputRef.current.value = ""
      fileInputRef.current.click()
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    void uploadLogoFile(file)
  }

  async function handleDeleteLogo() {
    setDeleting(true)
    setError(null)
    setSuccess(null)

    try {
      await apiFetch("/api/me/settings/watermark/logo", {
        method: "DELETE",
      })
      await refresh()
      setEnabled(false)
      setSuccess("机构 Logo 已删除，水印已自动关闭")
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败，请重试")
    } finally {
      setDeleting(false)
    }
  }

  if (!ready || !user) {
    return <div className="text-sm text-muted-foreground">正在加载设置…</div>
  }

  const isVipActive = hasActiveVip(user)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">设置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          管理账户信息与机构水印配置。
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="account">
            <ShieldCheck className="h-4 w-4" />
            账户信息
          </TabsTrigger>
          <TabsTrigger value="watermark">
            <Settings2 className="h-4 w-4" />
            机构水印
          </TabsTrigger>
        </TabsList>

        <TabsContent value="account">
          <Card>
            <CardHeader>
              <CardTitle>账户信息</CardTitle>
              <CardDescription>当前账号的基础资料与会员状态。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  昵称
                </div>
                <div className="text-sm font-medium">{user.name}</div>
              </div>
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  邮箱
                </div>
                <div className="text-sm font-medium">{user.email}</div>
              </div>
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  角色
                </div>
                <div className="text-sm font-medium">
                  {user.role === "admin" ? "管理员" : "普通用户"}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  会员状态
                </div>
                <div className="text-sm font-medium">
                  {user.vipTier === "super"
                    ? "超级会员"
                    : user.vipTier === "vip"
                      ? "VIP"
                      : "免费用户"}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="watermark">
          <Card>
            <CardHeader>
              <CardTitle>机构水印</CardTitle>
              <CardDescription>
                配置机构 Logo 后，批量生成页会按默认偏好选中“添加到本批次”。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="institution-name">机构名称</Label>
                    <Input
                      id="institution-name"
                      value={institutionName}
                      onChange={(event) => setInstitutionName(event.target.value)}
                      placeholder="例如：海淀实验校"
                      maxLength={100}
                    />
                    <p className="text-xs text-muted-foreground">
                      第一版只渲染 Logo，本字段先作为设置资料保存。
                    </p>
                  </div>

                  <div className="space-y-3">
                    <Label htmlFor="watermark-logo">机构 Logo</Label>
                    <input
                      id="watermark-logo"
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploading}
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleUploadClick}
                        disabled={uploading}
                      >
                        {uploading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            上传中
                          </>
                        ) : (
                          <>
                            <ImagePlus className="h-4 w-4" />
                            上传 Logo
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleDeleteLogo()}
                        disabled={!user.watermark.logoUrl || deleting}
                      >
                        {deleting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            删除中
                          </>
                        ) : (
                          <>
                            <Trash2 className="h-4 w-4" />
                            删除 Logo
                          </>
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      点击“上传 Logo”会直接打开文件选择器，选完后自动上传。建议上传透明背景 PNG，支持 PNG / JPG / WEBP，大小不超过 2MB。
                      删除 Logo 后，已选择水印的历史图片会暂时显示原图，重新上传 Logo 后会重新生效。
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-border bg-card/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium">默认添加机构水印</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        每次生成前仍可在批量生成页单独关闭。当前透明度固定为 35%，Logo 会显示在图片右上角。
                      </div>
                    </div>
                    <Switch
                      checked={enabled}
                      onCheckedChange={setEnabled}
                      disabled={!user.watermark.logoUrl || !isVipActive}
                    />
                  </div>

                  {!isVipActive ? (
                    <div className="rounded-xl border border-border bg-secondary/30 px-4 py-3 text-sm">
                      <div className="font-medium">开通 VIP 后可启用机构水印</div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        已上传的 Logo 会保留，VIP 生效后即可设置默认水印偏好。
                      </p>
                      <Button className="mt-3" size="sm" variant="outline" asChild>
                        <Link href="/dashboard/membership">开通 VIP</Link>
                      </Button>
                    </div>
                  ) : null}

                  {!user.watermark.logoUrl ? (
                    <p className="text-xs text-muted-foreground">
                      请先上传机构 Logo，随后才能开启水印。
                    </p>
                  ) : null}

                  {user.watermark.updatedAt ? (
                    <p className="text-xs text-muted-foreground">
                      最近更新：{formatDateTime(user.watermark.updatedAt)}
                    </p>
                  ) : null}

                  {uploadingFileName ? (
                    <p className="text-xs text-muted-foreground">
                      正在上传：{uploadingFileName}
                    </p>
                  ) : null}

                  {error ? <p className="text-sm text-destructive">{error}</p> : null}
                  {success ? <p className="text-sm text-emerald-600">{success}</p> : null}

                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={saving}
                    >
                      {saving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          保存中
                        </>
                      ) : (
                        "保存设置"
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-sm font-medium">Logo 预览</div>
                  <div className="overflow-hidden rounded-2xl border border-dashed border-border bg-secondary/30">
                    {user.watermark.logoUrl ? (
                      <div className="relative aspect-[4/3]">
                        <Image
                          src={user.watermark.logoUrl}
                          alt="机构 Logo"
                          fill
                          unoptimized
                          className="object-contain p-6"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 text-center">
                        <Building2 className="h-8 w-8 text-muted-foreground" />
                        <div className="text-sm text-muted-foreground">
                          暂未上传机构 Logo
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-border bg-card/60 p-4 text-sm">
                    <div className="font-medium">当前状态</div>
                    <div className="mt-2 space-y-1 text-muted-foreground">
                      <div>
                        机构名称：{user.watermark.institutionName || "未填写"}
                      </div>
                      <div>
                        默认偏好：
                        {isVipActive && user.watermark.enabled ? "默认添加" : "默认不添加"}
                      </div>
                      <div>透明度：{user.watermark.opacity}%</div>
                      <div>版本号：v{user.watermark.version}</div>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
