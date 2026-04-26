"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"

import { AnnouncementContentEditor } from "@/components/admin/announcement-content-editor"
import { AnnouncementRenderer } from "@/components/announcements/announcement-renderer"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api-client"
import type {
  AdminAnnouncement,
  AnnouncementContent,
  AnnouncementStatus,
} from "@/types/announcement"

const emptyContent: AnnouncementContent = {
  version: 1,
  blocks: [
    {
      type: "paragraph",
      children: [],
    },
  ],
}

type FormState = {
  title: string
  summary: string
  contentJson: AnnouncementContent
  status: AnnouncementStatus
  priority: string
  requireAck: boolean
  startsAt: string
  endsAt: string
}

const emptyForm: FormState = {
  title: "",
  summary: "",
  contentJson: emptyContent,
  status: "draft",
  priority: "0",
  requireAck: true,
  startsAt: "",
  endsAt: "",
}

function toDateTimeLocal(value?: string | null) {
  if (!value) return ""
  return value.replace(" ", "T").slice(0, 16)
}

function formFromAnnouncement(item: AdminAnnouncement | null): FormState {
  if (!item) return emptyForm

  return {
    title: item.title,
    summary: item.summary ?? "",
    contentJson: item.contentJson,
    status: item.status,
    priority: String(item.priority),
    requireAck: item.requireAck,
    startsAt: toDateTimeLocal(item.startsAt),
    endsAt: toDateTimeLocal(item.endsAt),
  }
}

export function AnnouncementFormDialog({
  open,
  onOpenChange,
  announcement,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  announcement: AdminAnnouncement | null
  onSaved: () => Promise<void> | void
}) {
  const [form, setForm] = useState<FormState>(emptyForm)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setForm(formFromAnnouncement(announcement))
    setError(null)
  }, [announcement, open])

  async function submitForm() {
    if (!form.title.trim()) {
      setError("请填写公告标题")
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const body = {
        title: form.title.trim(),
        summary: form.summary.trim() || null,
        contentJson: form.contentJson,
        status: form.status,
        priority: Number(form.priority || 0),
        requireAck: form.requireAck,
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
      }

      if (announcement) {
        await apiFetch(`/api/admin/announcements/${announcement.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        })
      } else {
        await apiFetch("/api/admin/announcements", {
          method: "POST",
          body: JSON.stringify(body),
        })
      }

      await onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "公告保存失败")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{announcement ? "编辑公告" : "新建公告"}</DialogTitle>
          <DialogDescription>
            发布后，符合展示时间的未读用户会在登录后逐条看到公告弹框。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="announcement-title">标题</Label>
              <Input
                id="announcement-title"
                value={form.title}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="例如：生成服务维护通知"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="announcement-summary">摘要</Label>
              <Textarea
                id="announcement-summary"
                rows={2}
                value={form.summary}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, summary: event.target.value }))
                }
                placeholder="可选，用于公告弹框标题下方的简短说明"
              />
            </div>

            <div className="space-y-2">
              <Label>状态</Label>
              <Select
                value={form.status}
                onValueChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    status: value as AnnouncementStatus,
                  }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">草稿</SelectItem>
                  <SelectItem value="published">发布</SelectItem>
                  <SelectItem value="archived">下线</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="announcement-priority">优先级</Label>
              <Input
                id="announcement-priority"
                type="number"
                value={form.priority}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, priority: event.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="announcement-starts-at">开始时间</Label>
              <Input
                id="announcement-starts-at"
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, startsAt: event.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="announcement-ends-at">结束时间</Label>
              <Input
                id="announcement-ends-at"
                type="datetime-local"
                value={form.endsAt}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, endsAt: event.target.value }))
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-3 md:col-span-2">
              <div>
                <Label htmlFor="announcement-require-ack">必须已阅</Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  开启后用户必须点击已阅，未确认会再次弹出。
                </p>
              </div>
              <Switch
                id="announcement-require-ack"
                checked={form.requireAck}
                onCheckedChange={(checked) =>
                  setForm((prev) => ({ ...prev, requireAck: checked }))
                }
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>公告内容</Label>
            <AnnouncementContentEditor
              value={form.contentJson}
              onChange={(contentJson) =>
                setForm((prev) => ({ ...prev, contentJson }))
              }
            />
          </div>

          <div className="space-y-2">
            <Label>预览</Label>
            <div className="rounded-lg border border-border bg-card/60 p-4">
              <AnnouncementRenderer content={form.contentJson} />
            </div>
          </div>

          {error ? (
            <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button type="button" disabled={submitting} onClick={() => void submitForm()}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                保存中
              </>
            ) : (
              "保存"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
