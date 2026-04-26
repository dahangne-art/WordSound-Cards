import type {
  AnnouncementContent,
  AnnouncementInline,
} from "@/types/announcement"

function isSafeHref(href: string) {
  return (
    href.startsWith("/") ||
    href.startsWith("https://") ||
    href.startsWith("http://")
  )
}

function renderInline(inline: AnnouncementInline, key: string) {
  const className = inline.bold ? "font-semibold" : undefined

  if (inline.type === "link") {
    if (!isSafeHref(inline.href)) return null

    const external =
      inline.href.startsWith("http://") || inline.href.startsWith("https://")

    return (
      <a
        key={key}
        href={inline.href}
        target={external ? "_blank" : undefined}
        rel={external ? "noreferrer" : undefined}
        className="text-primary underline underline-offset-4 hover:text-primary/80"
      >
        <span className={className}>{inline.text}</span>
      </a>
    )
  }

  return (
    <span key={key} className={className}>
      {inline.text}
    </span>
  )
}

function renderInlineList(items: AnnouncementInline[], blockIndex: number) {
  return items.map((inline, inlineIndex) =>
    renderInline(inline, `${blockIndex}-${inlineIndex}`),
  )
}

export function AnnouncementRenderer({
  content,
}: {
  content: AnnouncementContent
}) {
  const blocks = Array.isArray(content.blocks) ? content.blocks : []

  if (blocks.length === 0) {
    return <p className="text-sm text-muted-foreground">暂无公告内容</p>
  }

  return (
    <div className="space-y-4 text-sm leading-6 text-foreground">
      {blocks.map((block, blockIndex) => {
        if (block.type === "divider") {
          return <div key={blockIndex} className="border-t border-border" />
        }

        if (block.type === "heading") {
          const className =
            block.level === 3
              ? "text-base font-semibold leading-6"
              : "font-serif text-xl font-semibold tracking-tight"

          return (
            <h2 key={blockIndex} className={className}>
              {renderInlineList(block.children, blockIndex)}
            </h2>
          )
        }

        if (block.type === "list") {
          return (
            <ul
              key={blockIndex}
              className="list-disc space-y-2 pl-5 text-sm leading-6 text-foreground/90"
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  {item.map((inline, inlineIndex) =>
                    renderInline(
                      inline,
                      `${blockIndex}-${itemIndex}-${inlineIndex}`,
                    ),
                  )}
                </li>
              ))}
            </ul>
          )
        }

        if (block.type === "paragraph") {
          return (
            <p key={blockIndex} className="text-sm leading-6 text-foreground/90">
              {renderInlineList(block.children, blockIndex)}
            </p>
          )
        }

        return null
      })}
    </div>
  )
}
