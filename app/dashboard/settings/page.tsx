"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  ImagePlus,
  Loader2,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { MascotEmptyState } from "@/components/mascot-empty-state"
import { MobileActionBar } from "@/components/mobile/mobile-shell"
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
import { useAuth } from "@/lib/auth-context"
import { apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"

function hasActiveVip(user: { vipTier: string; vipExpireAt?: string | null }) {
  if (user.vipTier !== "vip" && user.vipTier !== "super") return false
  if (!user.vipExpireAt) return false
  return new Date(user.vipExpireAt).getTime() > Date.now()
}

export default function DashboardSettingsPage() {
  const { user, ready, refresh, localMode } = useAuth()
  const searchParams = useSearchParams()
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
    setEnabled((localMode || hasActiveVip(user)) && user.watermark.enabled)
  }, [
    localMode,
    user?.id,
    user?.vipTier,
    user?.vipExpireAt,
    user?.watermark.enabled,
    user?.watermark.institutionName,
  ])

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

  const isVipActive = localMode || hasActiveVip(user)
  const section =
    searchParams.get("tab") === "watermark" ? "watermark" : "account"

  return (
    <div className="space-y-6 pb-36 md:pb-0">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight md:text-3xl">
          {section === "watermark" ? "机构水印" : "设置"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {section === "watermark"
            ? "上传机构 Logo，并设置默认水印偏好。"
            : "管理当前账号的基础资料与会员状态。"}
        </p>
      </div>

      {section === "account" ? (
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
        ) : (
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

                  {!localMode && !isVipActive ? (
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

                  <div className="hidden items-center gap-3 md:flex">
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
                      <MascotEmptyState
                        className="aspect-[4/3] justify-center border-0 bg-transparent px-4 py-5 shadow-none"
                        imageClassName="h-24 w-24 md:h-24 md:w-24"
                        title="还没有上传机构 Logo"
                        description="上传后，园丁AI会在预览和下载图上帮你自动叠加机构 Logo。"
                      />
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
        )}

      {section === "watermark" ? (
        <MobileActionBar
          className="bottom-[4.75rem]"
          meta={
            error ? (
              <span className="text-destructive">{error}</span>
            ) : success ? (
              <span className="text-emerald-700">{success}</span>
            ) : !isVipActive ? (
              <span>开通 VIP 后可启用机构 Logo 水印</span>
            ) : !user.watermark.logoUrl ? (
              <span>请先上传机构 Logo，再保存水印偏好</span>
            ) : (
              <span>保存机构名称和默认水印偏好</span>
            )
          }
        >
          <Button
            type="button"
            className="h-11 rounded-full"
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
        </MobileActionBar>
      ) : null}
    </div>
  )
}
