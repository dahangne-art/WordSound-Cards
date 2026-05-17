import "server-only"

import type { LayerDemoHotspot, LayerDemoNode } from "@/types/layer-demo"

function vocabularyText(hotspot: LayerDemoHotspot) {
  const vocabulary = hotspot.detail?.vocabulary ?? []
  if (!vocabulary.length) return "- none"
  return vocabulary
    .slice(0, 4)
    .map((item) => {
      const parts = [
        item.word,
        item.zh ? `Chinese: ${item.zh}` : "",
        item.example ? `Example: ${item.example}` : "",
      ].filter(Boolean)
      return `- ${parts.join(" / ")}`
    })
    .join("\n")
}

export function buildLayerDemoDetailFramePrompt(input: {
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  const detailTitle =
    input.hotspot.detail?.nextPageTitle ||
    input.hotspot.detail?.title ||
    `${input.hotspot.label} detail`
  const summary = input.hotspot.detail?.summary || input.hotspot.reason || ""
  const useCase = input.hotspot.detail?.useCase || input.hotspot.zh

  return [
    "You are continuing an illustrated English-learning flipbook.",
    "",
    "The parent page is an airport-security English learning illustration.",
    `Parent scene topic: ${input.parentNode.userPrompt}`,
    `Parent visual style: warm paper-like educational illustration, clean ink outlines, soft muted colors, simple shapes, teaching-card feel.`,
    "",
    "The clicked subject is:",
    `- English label: ${input.hotspot.label}`,
    `- Chinese label: ${input.hotspot.zhLabel}`,
    `- Learning title: ${detailTitle}`,
    `- English sentence: ${input.hotspot.sentence}`,
    `- Chinese explanation: ${input.hotspot.zh}`,
    `- Use case: ${useCase}`,
    summary ? `- Summary: ${summary}` : "",
    "",
    "Useful vocabulary for callouts:",
    vocabularyText(input.hotspot),
    "",
    "Generate the next page as a complete new 16:9 illustrated detail page.",
    "Do not crop the parent image. Redraw a new coherent page.",
    "The clicked subject must become the main visual anchor, large and clear, occupying 35%-55% of the canvas.",
    "Keep a small amount of airport-security context, such as a tray, scanner belt, counter, queue sign, or passenger action, but do not let other objects dominate.",
    "",
    "Include inside the image:",
    `- A clear readable title: ${detailTitle}`,
    `- One short readable English sentence: ${input.hotspot.sentence}`,
    "- 2 to 4 short readable callout labels around the object.",
    "- A visual explanation of how this object is used at airport security.",
    "",
    "Composition requirements:",
    "- The clicked subject must be centered or slightly off-center, not cut off by the edge.",
    "- The page must work as the exact end frame of a first-frame/end-frame video transition.",
    "- Use stable composition, clean silhouettes, clear object boundaries, and enough empty space for future hover masks.",
    "- Text must be large, sparse, and readable; no dense paragraphs.",
    "",
    "Style lock:",
    "- Match the parent page style: warm paper educational illustration, clean line art, same line weight, soft muted colors, not photorealistic.",
    "- Make it feel like the next page of the same illustrated learning book.",
    "",
    "Avoid:",
    "- old masks, red circles, cursor marks, bounding boxes, UI panels, buttons, app chrome, watermarks",
    "- tiny unreadable text, dense paragraphs, unrelated objects, photorealism, collage layout",
    "- putting the clicked subject at the extreme edge",
    "",
    "Output one PNG-style 16:9 image.",
  ]
    .filter(Boolean)
    .join("\n")
}

