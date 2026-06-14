import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  type CardStyle,
  type ImageAspectRatio,
} from "@/types/generator"

export interface StyleOption {
  id: CardStyle
  label: string
  hint: string
  direction: string
}

export interface ImageAspectRatioOption {
  id: ImageAspectRatio
  label: string
  hint: string
  prompt: string
  preview: {
    width: number
    height: number
  }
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

export { DEFAULT_IMAGE_ASPECT_RATIO }

export const IMAGE_ASPECT_RATIO_OPTIONS: ImageAspectRatioOption[] = [
  {
    id: "16:9",
    label: "16:9 横版",
    hint: "宽屏课件",
    prompt:
      "16:9 horizontal landscape canvas, wide classroom-screen layout, width much greater than height",
    preview: { width: 24, height: 14 },
  },
  {
    id: "4:3",
    label: "4:3 横版",
    hint: "传统投影",
    prompt:
      "4:3 horizontal landscape canvas, classic projector layout, width greater than height",
    preview: { width: 22, height: 16 },
  },
  {
    id: "3:2",
    label: "3:2 横版",
    hint: "图文卡片",
    prompt:
      "3:2 horizontal landscape canvas, teaching-card layout, width greater than height",
    preview: { width: 24, height: 16 },
  },
  {
    id: "1:1",
    label: "1:1 方图",
    hint: "正方形",
    prompt: "1:1 square canvas",
    preview: { width: 18, height: 18 },
  },
  {
    id: "2:3",
    label: "2:3 竖版",
    hint: "竖向卡片",
    prompt:
      "2:3 vertical portrait canvas, height greater than width",
    preview: { width: 14, height: 21 },
  },
  {
    id: "3:4",
    label: "3:4 竖版",
    hint: "竖向教材",
    prompt:
      "3:4 vertical portrait canvas, height greater than width",
    preview: { width: 15, height: 20 },
  },
  {
    id: "9:16",
    label: "9:16 竖屏",
    hint: "手机竖屏",
    prompt:
      "9:16 vertical portrait canvas, phone-screen layout, height much greater than width",
    preview: { width: 13, height: 23 },
  },
  {
    id: "auto",
    label: "自适应",
    hint: "AI 判断",
    prompt:
      "an AI-selected composition that best fits the scene, objects, and label layout",
    preview: { width: 18, height: 18 },
  },
]

export const EXAMPLE_PROMPTS: string[] = [
  "机场候机厅的常见设施",
  "厨房烹饪时会用到的物品",
  "高铁站台与车厢内部",
  "人体消化系统的主要器官",
]
