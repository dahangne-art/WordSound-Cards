"use client"

import { useEffect, useState } from "react"

export type LayerDemoStudyViewport = {
  width: number
  height: number
  ready: boolean
  isMobile: boolean
  isLandscape: boolean
}

const INITIAL_VIEWPORT: LayerDemoStudyViewport = {
  width: 0,
  height: 0,
  ready: false,
  isMobile: false,
  isLandscape: false,
}

function readViewport(): LayerDemoStudyViewport {
  if (typeof window === "undefined") {
    return INITIAL_VIEWPORT
  }

  const width = window.innerWidth
  const height = window.innerHeight
  return {
    width,
    height,
    ready: true,
    isMobile: width < 768,
    isLandscape: width > height,
  }
}

export function useLayerDemoStudyViewport() {
  const [viewport, setViewport] =
    useState<LayerDemoStudyViewport>(INITIAL_VIEWPORT)

  useEffect(() => {
    function updateViewport() {
      setViewport(readViewport())
    }

    updateViewport()
    window.addEventListener("resize", updateViewport)
    window.addEventListener("orientationchange", updateViewport)

    return () => {
      window.removeEventListener("resize", updateViewport)
      window.removeEventListener("orientationchange", updateViewport)
    }
  }, [])

  return viewport
}
