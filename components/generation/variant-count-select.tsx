"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  GENERATION_VARIANT_OPTIONS,
  getGenerationCost,
  getGenerationVariantOption,
  getGenerationVariantTotalCost,
  toGenerationVariantCount,
  type GenerationVariantCount,
} from "@/lib/packages"
import { cn } from "@/lib/utils"
import type { ImageProvider } from "@/types/generator"

export function VariantCountSelect({
  value,
  provider,
  disabled,
  triggerPrefix,
  triggerClassName,
  compactOnMobile = false,
  tooltipMode = "single",
  onChange,
}: {
  value: GenerationVariantCount
  provider: ImageProvider
  disabled?: boolean
  triggerPrefix?: string
  triggerClassName?: string
  compactOnMobile?: boolean
  tooltipMode?: "single" | "batch"
  onChange: (value: GenerationVariantCount) => void
}) {
  const selectedOption = getGenerationVariantOption(value)
  const totalCost = getGenerationVariantTotalCost(provider, value)
  const baseCost = getGenerationCost(provider)

  return (
    <Select
      value={String(value)}
      onValueChange={(nextValue) => onChange(toGenerationVariantCount(nextValue))}
      disabled={disabled}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <SelectTrigger
            size="sm"
            className={cn(
              "h-9 min-w-[6.75rem] rounded-full border-border bg-secondary/40 px-3 text-xs shadow-none sm:text-sm",
              compactOnMobile && "min-w-0 px-2.5 sm:min-w-[6.75rem] sm:px-3",
              triggerClassName,
            )}
            aria-label="选择出图数量"
          >
            <span data-slot="select-value" className="flex items-center gap-2">
              {triggerPrefix ? (
                <>
                  <span
                    className={cn(
                      "text-xs text-muted-foreground",
                      compactOnMobile && "hidden sm:inline",
                    )}
                  >
                    {triggerPrefix}
                  </span>
                  <span className="font-medium">{selectedOption.label}</span>
                </>
              ) : (
                <>
                  <span className="font-medium">{selectedOption.label}</span>
                  <span
                    className={cn(
                      "text-xs text-muted-foreground",
                      compactOnMobile && "hidden sm:inline",
                    )}
                  >
                    出图
                  </span>
                </>
              )}
            </span>
          </SelectTrigger>
        </TooltipTrigger>
        <TooltipContent
          sideOffset={8}
          className="max-w-[calc(100vw-2rem)] whitespace-normal text-center leading-5 sm:max-w-xs"
        >
          {value === 1
            ? tooltipMode === "batch"
              ? `每个主题生成 1 张图片，每主题 ${totalCost} credits。`
              : `生成 1 张图片，本次 ${totalCost} credits。`
            : tooltipMode === "batch"
              ? `每个主题并行生成 ${value} 张候选图，原价 ${
                  baseCost * value
                } credits，${selectedOption.discountLabel}后每主题 ${totalCost} credits。`
              : `可针对当前任务（同一个场景）并行生成 ${value} 张候选图，原价 ${
                baseCost * value
              } credits，${selectedOption.discountLabel}后 ${totalCost} credits。`}
        </TooltipContent>
      </Tooltip>
      <SelectContent className="rounded-2xl border-border p-1 shadow-lg">
        {GENERATION_VARIANT_OPTIONS.map((option) => {
          const optionCost = getGenerationVariantTotalCost(provider, option.count)
          const isSelected = option.count === value

          return (
            <SelectItem
              key={option.count}
              value={String(option.count)}
              textValue={`${option.label} 出图`}
              title={`${option.description}，本次 ${optionCost} credits`}
              className="rounded-xl px-3 py-2 focus:bg-orange-50 focus:text-foreground data-[highlighted]:bg-orange-50 data-[highlighted]:text-foreground data-[state=checked]:bg-orange-500 data-[state=checked]:text-white data-[state=checked]:focus:bg-orange-500 data-[state=checked]:focus:text-white data-[state=checked]:data-[highlighted]:bg-orange-500 data-[state=checked]:data-[highlighted]:text-white [&>span:first-child]:hidden"
            >
              <span className="flex w-full min-w-[11rem] items-center justify-between gap-4">
                <span className="font-medium">{option.label}</span>
                <span
                  className={cn(
                    "text-xs",
                    isSelected ? "text-white/90" : "text-muted-foreground",
                  )}
                >
                  {option.discountLabel} · {optionCost} credits
                </span>
              </span>
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}
