import Image from "next/image"
import type { ReactNode } from "react"

import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import { cn } from "@/lib/utils"

const DEFAULT_MASCOT_EMPTY_IMAGE = GARDENER_BIRD_ASSETS.empty

type MascotEmptyStateProps = {
  image?: string
  title: string
  description?: string
  action?: ReactNode
  className?: string
  imageClassName?: string
}

export function MascotEmptyState({
  image = DEFAULT_MASCOT_EMPTY_IMAGE,
  title,
  description,
  action,
  className,
  imageClassName,
}: MascotEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-[1.25rem] border border-dashed border-border bg-card/60 px-6 py-10 text-center shadow-sm",
        className,
      )}
    >
      <div
        className={cn(
          "relative h-24 w-24 overflow-hidden rounded-[1.35rem] border border-[#eadcc7] bg-[#fffdf7] shadow-[0_18px_42px_-32px_rgba(44,33,25,0.72)] md:h-28 md:w-28",
          imageClassName,
        )}
      >
        <Image
          src={image}
          alt=""
          fill
          sizes="(min-width: 768px) 112px, 96px"
          className="object-cover"
        />
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}
