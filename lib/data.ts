import type { CardStyle } from "@/types/generator"

export interface StyleOption {
  id: CardStyle
  label: string
  hint: string
  direction: string
}

export const STYLE_OPTIONS: StyleOption[] = [
  {
    id: "scene",
    label: "场景插画",
    hint: "人物 + 环境的生活场景",
    direction:
      "flat educational illustration, lively scene with several characters interacting with the environment, soft shading, clean outlines, warm neutral palette, painterly but simple forms",
  },
  {
    id: "cross-section",
    label: "剖面图解",
    hint: "结构剖视 · 标注式图鉴",
    direction:
      "technical educational cross-section diagram, clean flat illustration, clear depiction of internal components and surrounding context, subtle gradients, muted color palette, infographic aesthetic",
  },
  {
    id: "cartoon",
    label: "卡通手绘",
    hint: "儿童向卡通矢量",
    direction:
      "friendly cartoon vector illustration, rounded shapes, cheerful saturated colors, thick outlines, suitable for primary school vocabulary cards",
  },
]

export const DEFAULT_STYLE: CardStyle = "scene"

export const EXAMPLE_PROMPTS: string[] = [
  "机场候机厅的常见设施",
  "厨房烹饪时会用到的物品",
  "高铁站台与车厢内部",
  "人体消化系统的主要器官",
]
