"use client"

import { Loader2 } from "lucide-react"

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
import { formatDateTime } from "@/lib/format"
import type { UnreadAnnouncement } from "@/types/announcement"

export function AnnouncementDialog({
  announcement,
  currentIndex,
  total,
  submitting,
  error,
  onRead,
}: {
  announcement: UnreadAnnouncement
  currentIndex: number
  total: number
  submitting: boolean
  error: string | null
  onRead: () => void
}) {
  const hasNext = currentIndex + 1 < total

  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90vh] gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogHeader className="border-b border-border px-6 py-5 text-left">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <DialogDescription className="text-xs font-medium uppercase tracking-wider">
                平台公告
              </DialogDescription>
              <DialogTitle className="mt-2 break-words font-serif text-2xl leading-tight">
                {announcement.title}
              </DialogTitle>
              {announcement.summary || announcement.publishedAt ? (
                <div className="mt-2 text-xs text-muted-foreground">
                  {announcement.summary ? announcement.summary : null}
                  {announcement.summary && announcement.publishedAt ? " · " : null}
                  {announcement.publishedAt
                    ? formatDateTime(announcement.publishedAt)
                    : null}
                </div>
              ) : null}
            </div>
            <div className="shrink-0 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
              {currentIndex + 1} / {total}
            </div>
          </div>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto px-6 py-5">
          <div className="rounded-lg border border-border bg-card/60 p-4">
            <AnnouncementRenderer content={announcement.contentJson} />
          </div>
          {error ? (
            <div className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}
        </div>

        <DialogFooter className="border-t border-border px-6 py-4">
          <Button type="button" disabled={submitting} onClick={onRead}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                提交中
              </>
            ) : hasNext ? (
              "已阅，下一条"
            ) : (
              "已阅"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
