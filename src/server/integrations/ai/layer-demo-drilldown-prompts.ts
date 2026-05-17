import "server-only"

import { isLayerDemoTravelMapPrompt } from "@/src/server/integrations/ai/layer-demo-prompts"
import type { LayerDemoHotspot, LayerDemoNode } from "@/types/layer-demo"

function buildTravelMapChildImagePrompt(input: {
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  return [
    "Create the next page of an interactive AI English learning flipbook for a travel-map landmark.",
    "",
    "Parent travel-map topic:",
    input.parentNode.userPrompt,
    "",
    "The user clicked this landmark or scenic spot:",
    `- English label: ${input.hotspot.label}`,
    `- Chinese label: ${input.hotspot.zhLabel}`,
    `- Sentence: ${input.hotspot.sentence}`,
    `- Chinese explanation: ${input.hotspot.zh}`,
    `- Next focus: ${input.hotspot.nextPrompt}`,
    "",
    "Generate a 16:9 scenic-spot learning page focused on this place.",
    "",
    "Style:",
    "- Keep the same clean hand-drawn Chinese educational TV explainer map style.",
    "- Use pale flat colors, clean ink outlines, almost no shading, and an ivory paper feeling.",
    "- Keep the page readable from a distance.",
    "- Use simplified landmark architecture and clear visual hierarchy.",
    "",
    "Information design:",
    "- Include a large title area for the clicked place.",
    "- Show the landmark or scenic spot as the main visual subject.",
    "- Show 3 to 5 clearly separated place details that can become clickable hotspots.",
    "- Include travel-learning content such as a vocabulary area, example sentence area, or small route/context card.",
    "- Each important detail should have enough visual space for later interaction.",
    "",
    "Continuity:",
    "- The page should feel like entering deeper into the clicked map landmark.",
    "- Preserve the landmark identity, surrounding travel context, and overall map-flipbook style.",
    "- If useful, include a small inset or simplified map-route hint to connect back to the parent map.",
    "",
    "Avoid:",
    "- photorealism",
    "- 3D render",
    "- fantasy map",
    "- heavy watercolor texture",
    "- cinematic lighting",
    "- crowded UI",
    "- unrelated new landmarks",
    "- marketing layout",
    "- watermark",
    "- subtitles",
  ].join("\n")
}

export function buildLayerDemoChildImagePrompt(input: {
  parentNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  if (isLayerDemoTravelMapPrompt(input.parentNode.userPrompt)) {
    return buildTravelMapChildImagePrompt(input)
  }

  return [
    "Create the next page of an interactive AI English learning flipbook.",
    "",
    "Parent scene:",
    input.parentNode.userPrompt,
    "",
    "The user clicked this object:",
    `- English label: ${input.hotspot.label}`,
    `- Chinese label: ${input.hotspot.zhLabel}`,
    `- Sentence: ${input.hotspot.sentence}`,
    `- Chinese explanation: ${input.hotspot.zh}`,
    `- Next focus: ${input.hotspot.nextPrompt}`,
    "",
    "Generate a 16:9 detailed continuation page focused on this object.",
    "The page should feel like entering deeper into the object from the previous illustration.",
    "Keep the same warm educational illustration style.",
    "Show 3 to 5 visually separated details that can become clickable hotspots.",
    "Make object boundaries clear for segmentation.",
    "Avoid crowded composition.",
    "Avoid text-heavy UI panels.",
    "Avoid unrelated new objects.",
    "Do not create a marketing layout.",
    "Make the page itself the learning experience.",
  ].join("\n")
}

export function buildLayerDemoTransitionPrompt(input: {
  parentNode: LayerDemoNode
  childNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}) {
  if (isLayerDemoTravelMapPrompt(input.parentNode.userPrompt)) {
    return [
      "A smooth interactive educational flipbook transition from a hand-drawn travel map into a scenic-spot learning page.",
      "",
      `Parent travel map: ${input.parentNode.title || input.parentNode.userPrompt}`,
      `Selected landmark or place: ${input.hotspot.label}`,
      `Next learning page: ${input.childNode.title}`,
      "",
      "The camera starts on the full illustrated travel map.",
      "It follows the dotted route or visual map path toward the selected landmark.",
      "The selected landmark stays visually central as the scene resolves into the detailed scenic-spot learning page.",
      "Keep the same clean hand-drawn Chinese educational TV explainer style.",
      "Use pale flat colors, clean ink outlines, and stable map-like composition.",
      "No hard cuts.",
      "No text overlays added by the video.",
      "No unrelated landmarks or objects.",
      "Avoid cinematic camera drama, photorealism, 3D rendering, and heavy texture.",
      "Stable composition, readable educational feeling.",
    ].join("\n")
  }

  const label = input.hotspot.label.toLowerCase()
  const specialized = (() => {
    if (label.includes("passport")) {
      return [
        "The camera smoothly zooms into the passport from the airport check-in scene.",
        "The passport remains the visual anchor as the scene transforms into a close-up passport learning page.",
      ]
    }
    if (label.includes("boarding") || label.includes("ticket")) {
      return [
        "The camera follows the boarding pass from the airport check-in scene.",
        "The boarding pass expands into a detailed learning page showing flight number, gate, seat, and boarding information.",
      ]
    }
    if (label.includes("luggage") || label.includes("baggage") || label.includes("tag")) {
      return [
        "The camera gently moves toward the luggage tag.",
        "The tag becomes the visual anchor and transitions into a detailed baggage tag learning page with barcode, destination, and checked luggage details.",
      ]
    }
    return [
      `The camera gently moves from the full illustrated learning scene toward the selected object: ${input.hotspot.label}.`,
      "The selected object stays visually central as the scene resolves into the next detailed learning page.",
    ]
  })()

  return [
    "A smooth interactive educational flipbook transition.",
    "",
    `Parent page: ${input.parentNode.title || input.parentNode.userPrompt}`,
    `Selected object: ${input.hotspot.label}`,
    `Next page: ${input.childNode.title}`,
    "",
    ...specialized,
    "Use a soft zoom-in and morph-like visual continuity.",
    "Keep the warm illustrated style consistent.",
    "No hard cuts.",
    "No text overlays.",
    "No unrelated objects.",
    "Stable composition, clean educational feeling.",
  ].join("\n")
}
