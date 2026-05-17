"use client"

import {
  type MouseEvent,
  type PointerEvent,
  useRef,
} from "react"
import {
  EyeOff,
  MessageSquareText,
  PanelRightClose,
  PanelRightOpen,
  RotateCw,
  Tags,
} from "lucide-react"

import {
  getNextLayerDemoStudyAnnotationMode,
  type LayerDemoStudyAnnotationMode,
} from "@/components/layer-demo/layer-demo-study-utils"
import { cn } from "@/lib/utils"

type LayerDemoStudyControlsProps = {
  annotationMode: LayerDemoStudyAnnotationMode
  wordListOpen: boolean
  rotatedStudyView: boolean
  variant?: "default" | "rotated"
  className?: string
  onAnnotationModeChange: (mode: LayerDemoStudyAnnotationMode) => void
  onToggleWordList: () => void
  onToggleRotatedStudyView: () => void
}

const ANNOTATION_MODE_META: Record<
  LayerDemoStudyAnnotationMode,
  {
    label: string
    description: string
  }
> = {
  labels: {
    label: "标签",
    description: "当前显示单词标签",
  },
  detail: {
    label: "详解",
    description: "当前显示单词和中文提示",
  },
  off: {
    label: "隐藏",
    description: "当前隐藏图片标注",
  },
}

function AnnotationModeIcon({ mode }: { mode: LayerDemoStudyAnnotationMode }) {
  if (mode === "off") return <EyeOff className="h-3.5 w-3.5" />
  if (mode === "labels") return <Tags className="h-3.5 w-3.5" />
  return <MessageSquareText className="h-3.5 w-3.5" />
}

export function LayerDemoStudyControls({
  annotationMode,
  wordListOpen,
  rotatedStudyView,
  variant = "default",
  className,
  onAnnotationModeChange,
  onToggleWordList,
  onToggleRotatedStudyView,
}: LayerDemoStudyControlsProps) {
  const skipNextControlClickRef = useRef(false)
  const nextAnnotationMode = getNextLayerDemoStudyAnnotationMode(annotationMode)
  const annotationMeta = ANNOTATION_MODE_META[annotationMode]
  const nextAnnotationMeta = ANNOTATION_MODE_META[nextAnnotationMode]
  const annotationModeTitle = `${annotationMeta.description}，点击切换到${nextAnnotationMeta.label}`
  const rotated = variant === "rotated"
  const glassClass = rotated
    ? "border-white/45 bg-white/56 shadow-none backdrop-blur-md"
    : "border-white/80 bg-white/92 shadow-[0_14px_34px_-22px_rgba(15,23,42,0.55)] backdrop-blur"

  function runControlAction(
    event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    event.preventDefault()
    event.stopPropagation()
    action()
  }

  function runPointerControlAction(
    event: PointerEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    if (event.pointerType === "mouse") return
    skipNextControlClickRef.current = true
    runControlAction(event, action)
    window.setTimeout(() => {
      skipNextControlClickRef.current = false
    }, 400)
  }

  function runClickControlAction(
    event: MouseEvent<HTMLButtonElement>,
    action: () => void,
  ) {
    if (skipNextControlClickRef.current) {
      skipNextControlClickRef.current = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    runControlAction(event, action)
  }

  return (
    <div
      data-layer-demo-study-controls="true"
      className={cn(
        "pointer-events-none flex max-w-full flex-wrap items-center justify-end gap-1.5",
        rotated ? "flex-nowrap gap-1" : "",
        className,
      )}
    >
      <button
        type="button"
        aria-label={annotationModeTitle}
        aria-pressed={annotationMode !== "off"}
        title={annotationModeTitle}
        className={cn(
          "pointer-events-auto inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border font-semibold transition hover:bg-[#f8fcfe]",
          glassClass,
          rotated ? "h-9 px-2.5 text-[11px]" : "h-10 px-3 text-xs",
          annotationMode === "detail"
            ? "text-[#0f172a]"
            : annotationMode === "labels"
              ? "text-[#1681ad]"
              : "text-[#60717b]",
        )}
        onClick={(event) =>
          runClickControlAction(event, () =>
            onAnnotationModeChange(nextAnnotationMode),
          )
        }
        onPointerDown={(event) =>
          runPointerControlAction(event, () =>
            onAnnotationModeChange(nextAnnotationMode),
          )
        }
      >
        <AnnotationModeIcon mode={annotationMode} />
        <span>{annotationMeta.label}</span>
      </button>

      <button
        type="button"
        aria-label={wordListOpen ? "关闭单词列表" : "打开单词列表"}
        title={wordListOpen ? "关闭单词列表" : "打开单词列表"}
        className={cn(
          "pointer-events-auto inline-flex shrink-0 items-center justify-center rounded-xl border transition hover:bg-[#f8fcfe]",
          glassClass,
          rotated ? "h-9 w-9" : "h-10 w-10",
          wordListOpen ? "text-[#0f172a]" : "text-[#60717b]",
        )}
        onClick={(event) => runClickControlAction(event, onToggleWordList)}
        onPointerDown={(event) =>
          runPointerControlAction(event, onToggleWordList)
        }
      >
        {wordListOpen ? (
          <PanelRightClose className="h-5 w-5" />
        ) : (
          <PanelRightOpen className="h-5 w-5" />
        )}
      </button>

      <button
        type="button"
        aria-label={rotatedStudyView ? "恢复图片方向" : "旋转图片"}
        title={rotatedStudyView ? "恢复图片方向" : "旋转图片"}
        className={cn(
          "pointer-events-auto inline-flex shrink-0 items-center justify-center rounded-xl border transition hover:bg-[#f8fcfe]",
          glassClass,
          rotated ? "h-9 w-9" : "h-10 w-10",
          rotatedStudyView ? "bg-[#0f172a] text-white" : "text-[#60717b]",
        )}
        onClick={(event) =>
          runClickControlAction(event, onToggleRotatedStudyView)
        }
        onPointerDown={(event) =>
          runPointerControlAction(event, onToggleRotatedStudyView)
        }
      >
        <RotateCw className="h-5 w-5" />
      </button>
    </div>
  )
}
