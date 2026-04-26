"use client"

import { useEffect, useState } from "react"

import { AnnouncementDialog } from "@/components/announcements/announcement-dialog"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import type { UnreadAnnouncement } from "@/types/announcement"

export function AnnouncementGate() {
  const { ready, user } = useAuth()
  const userId = user?.id
  const [items, setItems] = useState<UnreadAnnouncement[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready || !userId) {
      setItems([])
      setIndex(0)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    apiFetch<{ announcements: UnreadAnnouncement[] }>(
      "/api/announcements/unread",
    )
      .then((data) => {
        if (cancelled) return
        setItems(data.announcements)
        setIndex(0)
      })
      .catch((err) => {
        if (cancelled) return
        console.error("[announcements] unread load failed:", err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [ready, userId])

  const current = items[index]

  async function markCurrentRead() {
    if (!current) return

    setSubmitting(true)
    setError(null)
    try {
      await apiFetch(`/api/announcements/${current.id}/read`, {
        method: "POST",
        body: JSON.stringify({}),
      })

      if (index + 1 < items.length) {
        setIndex((value) => value + 1)
      } else {
        setItems([])
        setIndex(0)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "已阅失败，请重试")
    } finally {
      setSubmitting(false)
    }
  }

  if (loading || !current) return null

  return (
    <AnnouncementDialog
      announcement={current}
      currentIndex={index}
      total={items.length}
      submitting={submitting}
      error={error}
      onRead={() => void markCurrentRead()}
    />
  )
}
