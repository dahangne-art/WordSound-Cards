"use client"

import { ImagePlus, Loader2, WandSparkles, X } from "lucide-react"
import { useRef } from "react"

import { VariantCountSelect } from "@/components/generation/variant-count-select"
import type { ImageStudioMode } from "@/components/image-studio/generation-mode-switch"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useIsMobile } from "@/hooks/use-mobile"
import { IMAGE_ASPECT_RATIO_OPTIONS, type ImageAspectRatioOption } from "@/lib/data"
import { DEFAULT_IMAGE_PROVIDER, type GenerationVariantCount } from "@/lib/packages"
import { cn } from "@/lib/utils"
import type { ImageAspectRatio } from "@/types/generator"

function getAspectRatioOption(value: ImageAspectRatio) {
  return (
    IMAGE_ASPECT_RATIO_OPTIONS.find((option) => option.id === value) ??
    IMAGE_ASPECT_RATIO_OPTIONS[0]
  )
}

function AspectRatioPreview({ option }: { option: ImageAspectRatioOption }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 rounded-[3px] border border-current/60 bg-current/10"
      style={{
        width: option.preview.width,
        height: option.preview.height,
      }}
    />
  )
}

function getCompactAspectRatioLabel(label: string) {
  return label.split(/\s+/)[0] ?? label
}

export function ImagePromptComposer({
  prompt,
  mode,
  aspectRatio,
  variantCount,
  busy,
  referenceImages = [],
  referenceUploading = false,
  authenticated,
  balance,
  estimatedCost,
  onPromptChange,
  onAspectRatioChange,
  onVariantCountChange,
  onReferenceUploadRequest = () => undefined,
  onReferenceFilesSelected = () => undefined,
  onRemoveReferenceImage = () => undefined,
  onSubmit,
}: {
  prompt: string
  mode: ImageStudioMode
  aspectRatio: ImageAspectRatio
  variantCount: GenerationVariantCount
  busy: boolean
  referenceImages?: Array<{
    url: string
    fileName: string
  }>
  referenceUploading?: boolean
  authenticated: boolean
  balance: number
  estimatedCost: number
  onPromptChange: (value: string) => void
  onAspectRatioChange: (value: ImageAspectRatio) => void
  onVariantCountChange: (value: GenerationVariantCount) => void
  onReferenceUploadRequest?: () => void
  onReferenceFilesSelected?: (files: FileList) => void
  onRemoveReferenceImage?: (url: string) => void
  onSubmit: () => void
}) {
  const isMobile = useIsMobile()
  const referenceInputRef = useRef<HTMLInputElement | null>(null)
  const insufficientBalance = authenticated && balance < estimatedCost
  const isBatchMode = mode === "batch"
  const canUseReferences = mode === "image"
  const selectedAspectRatioOption = getAspectRatioOption(aspectRatio)
  const description = isBatchMode
    ? "每行一个提示词，一次生成一组海报、教学图、产品图或社媒素材。"
    : "输入提示词，或从下方图库套用灵感，园丁鸟帮你整理画面，生成海报、插画和教学素材。"
  const placeholder = isBatchMode
    ? "每行一个提示词，例如：\n高级感咖啡品牌新品海报，白色陶瓷杯，深绿色包装，自然窗光\n未来城市夜景海报，霓虹反光，雨后街道，电影感\n极简科技产品主图，银色设备，白色背景，柔和阴影"
    : "描述你想生成的图片，例如：一张高级感咖啡品牌新品海报，白色陶瓷杯、深绿色包装、自然窗光、中文标题留白..."

  function requestReferenceUpload() {
    if (!canUseReferences || busy || referenceUploading) return
    if (!authenticated) {
      onReferenceUploadRequest()
      return
    }
    referenceInputRef.current?.click()
  }

  return (
    <section className="relative z-20 mx-auto w-full max-w-6xl px-3 pb-0 pt-10 sm:px-6 sm:pb-2 sm:pt-14 md:pt-24">
      <div className="flex flex-col items-center text-center">
        <h1 className="max-w-[22rem] font-serif text-3xl font-semibold leading-[1.08] text-balance text-[#102a36] sm:max-w-4xl sm:text-4xl lg:text-[2.85rem]">
          用
          <span className="relative mx-2 inline-block px-1 text-[#0ea5e9]">
            <span className="relative z-10 italic">园丁生图</span>
            <span className="absolute inset-x-0 bottom-1 h-2 rotate-[-2deg] rounded-full bg-[#8bd8ff]/45" />
          </span>
          长出灵感
        </h1>
        <p className="mt-3 max-w-xs text-sm leading-6 text-pretty text-[#6d7680] sm:max-w-2xl">
          {description}
        </p>
      </div>

      <div className="relative mx-auto mt-6 w-full max-w-5xl sm:mt-8">
        <div className="relative overflow-hidden rounded-[1.25rem] border border-[#c9e7f4] bg-white/90 p-2.5 text-left shadow-[0_24px_80px_-58px_rgba(14,116,144,0.88)] backdrop-blur focus-within:ring-2 focus-within:ring-[#7dd3fc] sm:p-4 md:rounded-[1.55rem] md:p-5">
          <div
            className="pointer-events-none absolute inset-x-10 bottom-0 h-20 bg-[#dff5ff]/70 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative">
            <Textarea
              value={prompt}
              onChange={(event) => onPromptChange(event.target.value)}
              placeholder={placeholder}
              className="image-studio-scrollbar h-36 min-h-36 max-h-36 resize-none overflow-y-auto border-0 bg-transparent px-1 py-1.5 text-base leading-7 text-[#102a36] shadow-none placeholder:text-[#9aa8b3] [field-sizing:fixed] focus-visible:ring-0 focus-visible:ring-offset-0 sm:h-40 sm:min-h-40 sm:max-h-40 sm:px-2 sm:py-2"
            />

            <div className="mt-0.5 flex min-h-10 flex-wrap items-center gap-1.5 border-t border-[#d8ebf4]/70 px-0.5 py-1.5 sm:mt-1 sm:min-h-11 sm:flex-nowrap sm:gap-2 sm:px-1 sm:py-2">
              <input
                ref={referenceInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                disabled={busy || referenceUploading || !canUseReferences}
                onChange={(event) => {
                  if (event.target.files?.length) {
                    onReferenceFilesSelected(event.target.files)
                    event.target.value = ""
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-[#d8ebf4] bg-white/70 px-2.5 text-xs text-[#365563] shadow-none hover:bg-[#f2fbff] sm:px-3"
                disabled={busy || referenceUploading || !canUseReferences}
                onClick={requestReferenceUpload}
                aria-label={referenceImages.length ? "添加参考图" : "上传参考图"}
              >
                {referenceUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {referenceImages.length ? "添加参考图" : "参考图"}
                </span>
              </Button>
              {referenceImages.length ? (
                <span className="-ml-1 text-xs text-[#8a99a3] sm:ml-0">
                  {referenceImages.length}/4
                </span>
              ) : null}
              {!canUseReferences ? (
                <span className="hidden text-xs text-[#8a99a3] sm:inline">
                  批量模式暂不使用参考图
                </span>
              ) : null}
              <Select
                value={aspectRatio}
                onValueChange={(value) =>
                  onAspectRatioChange(value as ImageAspectRatio)
                }
                disabled={busy}
              >
                <SelectTrigger
                  size="sm"
                  className="h-9 min-w-0 rounded-full border-[#d8ebf4] bg-white/70 px-2.5 text-xs shadow-none sm:min-w-[7.75rem] sm:px-3 sm:text-sm"
                  aria-label="选择图片比例"
                >
                  <span
                    data-slot="select-value"
                    className="flex items-center gap-1.5 sm:gap-2"
                  >
                    <AspectRatioPreview option={selectedAspectRatioOption} />
                    <span>
                      {isMobile
                        ? getCompactAspectRatioLabel(selectedAspectRatioOption.label)
                        : selectedAspectRatioOption.label}
                    </span>
                  </span>
                </SelectTrigger>
                <SelectContent className="rounded-2xl border-border p-1 shadow-lg">
                  {IMAGE_ASPECT_RATIO_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.id}
                      value={option.id}
                      textValue={option.label}
                      className="rounded-xl px-3 py-2"
                    >
                      <span className="flex min-w-[12rem] items-center gap-2">
                        <AspectRatioPreview option={option} />
                        <span>{option.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {option.hint}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <VariantCountSelect
                value={variantCount}
                provider={DEFAULT_IMAGE_PROVIDER}
                disabled={busy}
                triggerPrefix={isBatchMode ? "每提示词" : undefined}
                triggerClassName="border-[#d8ebf4] bg-white/70"
                compactOnMobile
                tooltipMode={isBatchMode ? "batch" : "single"}
                onChange={onVariantCountChange}
              />

              <span className="hidden min-w-0 flex-1 sm:block" aria-hidden="true" />

              <div
                className={cn(
                  "flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end sm:gap-2",
                  referenceImages.length ? "mt-0" : "mt-1 sm:mt-0",
                )}
              >
                <span className="hidden whitespace-nowrap text-xs font-medium text-[#6d7680] sm:inline">
                  预计 {estimatedCost} credits
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="h-10 w-full rounded-full bg-[#0ea5e9] px-4 font-semibold text-white shadow-[0_14px_32px_-24px_rgba(14,165,233,0.95)] hover:bg-[#0284c7] sm:h-9 sm:w-auto"
                  disabled={busy || !prompt.trim() || insufficientBalance}
                  onClick={onSubmit}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <WandSparkles className="h-4 w-4" />
                  )}
                  {busy
                    ? "生成中"
                    : !authenticated
                      ? "登录后生成"
                      : insufficientBalance
                        ? "点数不足"
                        : "生成图片"}
                </Button>
              </div>
            </div>

            {referenceImages.length ? (
              <div className="flex flex-wrap gap-1.5 px-0.5 pb-0.5 pt-1.5 sm:gap-2 sm:px-1 sm:pb-1 sm:pt-2">
                {referenceImages.map((image) => (
                  <span
                    key={image.url}
                    className="inline-flex h-8 max-w-[10rem] items-center gap-1 rounded-full border border-[#d8ebf4] bg-white/75 py-0.5 pl-1 pr-1.5 text-xs text-[#365563]"
                  >
                    <img
                      src={image.url}
                      alt=""
                      className="h-6 w-6 rounded-full object-cover"
                    />
                    <span className="min-w-0 truncate">{image.fileName}</span>
                    <button
                      type="button"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#6d7680] hover:bg-[#e6f6fc] hover:text-[#102a36]"
                      disabled={busy || referenceUploading}
                      aria-label={`删除参考图 ${image.fileName}`}
                      onClick={() => onRemoveReferenceImage(image.url)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
