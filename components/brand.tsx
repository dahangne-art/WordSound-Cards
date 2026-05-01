import Image from "next/image"

import { cn } from "@/lib/utils"

export const BRAND_NAME = "教育工坊"
export const BRAND_TITLE = `${BRAND_NAME} · 教学素材工作台`
export const BRAND_DESCRIPTION =
  "面向老师和家长的中文教育 Web 应用：先整理教学场景与词汇，生成可审阅的英文教学 Prompt，再生成适合课堂与家庭使用的英语单词卡片。"
export const BRAND_MASCOT_IMAGE = "/ip-concepts/ip-home-hero-assistant.jpg"

type BrandMarkProps = {
  className?: string
}

type BrandLockupProps = {
  variant?: "classic" | "mascot"
  caption?: string
  className?: string
  markClassName?: string
  titleClassName?: string
  captionClassName?: string
}

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 72 72"
      aria-hidden="true"
      className={cn("h-10 w-10 shrink-0", className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="6" y="6" width="60" height="60" rx="20" fill="#FFF8EE" />
      <rect
        x="6"
        y="6"
        width="60"
        height="60"
        rx="20"
        stroke="#2C2119"
        strokeWidth="2.5"
      />
      <path
        d="M21.5 22.5C21.5 19.7386 23.7386 17.5 26.5 17.5H42.5C45.2614 17.5 47.5 19.7386 47.5 22.5V25.5L21.5 31.5V22.5Z"
        fill="#21867A"
      />
      <path
        d="M18 28.4898C18 25.9403 19.9035 23.7904 22.435 23.4828L40.144 21.3305C43.1511 20.9648 45.777 23.3101 45.777 26.3393V42.6166C45.777 45.1662 43.8735 47.316 41.342 47.6237L23.633 49.776C20.6259 50.1416 18 47.7963 18 44.7671V28.4898Z"
        fill="#50B8A7"
        stroke="#2C2119"
        strokeWidth="2.5"
      />
      <path
        d="M26.916 27.7492C26.916 24.9878 29.1545 22.7492 31.916 22.7492H51.084C53.8455 22.7492 56.084 24.9878 56.084 27.7492V46.9172C56.084 49.6787 53.8455 51.9172 51.084 51.9172H31.916C29.1545 51.9172 26.916 49.6787 26.916 46.9172V27.7492Z"
        fill="#F59E0B"
        stroke="#2C2119"
        strokeWidth="2.5"
      />
      <path
        d="M45.491 22.7492H50.959C53.7909 22.7492 56.084 25.0423 56.084 27.8742V33.3422L45.491 22.7492Z"
        fill="#FED7AA"
      />
      <rect
        x="32.75"
        y="30.833"
        width="16.667"
        height="4.5"
        rx="2.25"
        fill="#FFF8EE"
      />
      <rect
        x="32.75"
        y="38.833"
        width="11"
        height="4.5"
        rx="2.25"
        fill="#FFF8EE"
      />
      <circle cx="47.583" cy="41.083" r="3.833" fill="#FFF8EE" />
    </svg>
  )
}

export function BrandLockup({
  variant = "classic",
  caption,
  className,
  markClassName,
  titleClassName,
  captionClassName,
}: BrandLockupProps) {
  if (variant === "mascot") {
    return (
      <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
        <span className="relative block shrink-0">
          <span
            className={cn(
              "relative block h-8 w-8 overflow-hidden rounded-[0.7rem] border border-[#a8dff4] bg-white shadow-[0_8px_18px_-16px_rgba(14,116,144,0.85)]",
              markClassName,
            )}
          >
            <Image
              src={BRAND_MASCOT_IMAGE}
              alt=""
              fill
              sizes="32px"
              className="scale-110 object-cover"
            />
          </span>
        </span>

        <span className="flex min-w-0 items-center">
          <span
            className={cn(
              "block truncate font-serif text-[1.08rem] font-semibold leading-none tracking-normal text-[#102a36]",
              titleClassName,
            )}
          >
            {BRAND_NAME}
          </span>
        </span>
      </div>
    )
  }

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="relative">
        <span className="absolute inset-0 rounded-[1.4rem] bg-[radial-gradient(circle_at_30%_20%,rgba(249,115,22,0.28),transparent_58%)] blur-sm" />
        <BrandMark className={cn("relative h-11 w-11", markClassName)} />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block font-serif text-xl font-semibold tracking-tight text-foreground",
            titleClassName,
          )}
        >
          {BRAND_NAME}
        </span>
        {caption ? (
          <span
            className={cn(
              "mt-0.5 block text-[11px] tracking-[0.18em] text-muted-foreground uppercase",
              captionClassName,
            )}
          >
            {caption}
          </span>
        ) : null}
      </span>
    </div>
  )
}
