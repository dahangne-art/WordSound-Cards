export type AnnouncementStatus = "draft" | "published" | "archived"

export type AnnouncementContent = {
  version: 1
  blocks: AnnouncementBlock[]
}

export type AnnouncementBlock =
  | AnnouncementParagraphBlock
  | AnnouncementHeadingBlock
  | AnnouncementListBlock
  | AnnouncementDividerBlock

export type AnnouncementInline =
  | {
      type: "text"
      text: string
      bold?: boolean
    }
  | {
      type: "link"
      text: string
      href: string
      bold?: boolean
    }

export type AnnouncementParagraphBlock = {
  type: "paragraph"
  children: AnnouncementInline[]
}

export type AnnouncementHeadingBlock = {
  type: "heading"
  level: 2 | 3
  children: AnnouncementInline[]
}

export type AnnouncementListBlock = {
  type: "list"
  items: AnnouncementInline[][]
}

export type AnnouncementDividerBlock = {
  type: "divider"
}

export type AdminAnnouncement = {
  id: number
  announcementNo: string
  title: string
  summary: string | null
  contentJson: AnnouncementContent
  status: AnnouncementStatus
  priority: number
  requireAck: boolean
  startsAt: string | null
  endsAt: string | null
  publishedAt: string | null
  readCount: number
  createdAt: string
  updatedAt: string
}

export type UnreadAnnouncement = {
  id: number
  announcementNo: string
  title: string
  summary: string | null
  contentJson: AnnouncementContent
  requireAck: boolean
  publishedAt: string | null
}
