import argparse
import json
from pathlib import Path

import cv2
import numpy as np


def load_ocr_items(path: str):
    with open(path, "r", encoding="utf-8") as file:
        data = json.load(file)
    return data.get("items", data if isinstance(data, list) else [])


def rect_area(rect):
    return max(0, rect["w"]) * max(0, rect["h"])


def contains_center(rect, box, padding):
    cx = box["x"] + box["w"] / 2
    cy = box["y"] + box["h"] / 2
    return (
        rect["x"] - padding <= cx <= rect["x"] + rect["w"] + padding
        and rect["y"] - padding <= cy <= rect["y"] + rect["h"] + padding
    )


def rect_distance(rect, box):
    cx = box["x"] + box["w"] / 2
    cy = box["y"] + box["h"] / 2
    rx = min(max(cx, rect["x"]), rect["x"] + rect["w"])
    ry = min(max(cy, rect["y"]), rect["y"] + rect["h"])
    return ((cx - rx) ** 2 + (cy - ry) ** 2) ** 0.5


def detect_white_bubbles(image):
    height, width = image.shape[:2]
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    saturation = hsv[:, :, 1]
    value = hsv[:, :, 2]

    mask = ((saturation < 85) & (value > 155)).astype(np.uint8) * 255
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=2)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=1)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    image_area = width * height
    min_area = image_area * 0.0015
    max_area = image_area * 0.18
    rects = []

    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        area = w * h
        if area < min_area or area > max_area:
            continue
        if w < width * 0.035 or h < height * 0.025:
            continue
        fill_rate = cv2.contourArea(contour) / max(1, area)
        if fill_rate < 0.45:
            continue

        rects.append(
            {
                "x": float(x),
                "y": float(y),
                "w": float(w),
                "h": float(h),
                "fillRate": float(fill_rate),
            }
        )

    return rects


def match_bubbles(rects, ocr_items, image_width, image_height):
    matches = []
    padding = max(image_width, image_height) * 0.015
    max_distance = max(image_width, image_height) * 0.04

    for item in ocr_items:
        box = item.get("box") or {}
        if not all(key in box for key in ["x", "y", "w", "h"]):
            continue

        containing = [rect for rect in rects if contains_center(rect, box, padding)]
        if containing:
            best = sorted(containing, key=rect_area)[0]
        else:
            nearby = [
                (rect_distance(rect, box), rect)
                for rect in rects
                if rect_distance(rect, box) <= max_distance
            ]
            if not nearby:
                continue
            best = sorted(nearby, key=lambda pair: (pair[0], rect_area(pair[1])))[0][1]

        matches.append(
            {
                "ocrId": item.get("id"),
                "box": {
                    "x": best["x"],
                    "y": best["y"],
                    "w": best["w"],
                    "h": best["h"],
                },
                "fillRate": best["fillRate"],
            }
        )

    return matches


def main():
    parser = argparse.ArgumentParser(
        description="Detect white vocabulary-card bubble boxes and match them to OCR ids."
    )
    parser.add_argument("image")
    parser.add_argument("--ocr-items", required=True)
    parser.add_argument("--output", "-o", required=True)
    args = parser.parse_args()

    image_path = str(Path(args.image).resolve())
    image = cv2.imread(image_path)
    if image is None:
        raise RuntimeError(f"Cannot read image: {image_path}")

    height, width = image.shape[:2]
    ocr_items = load_ocr_items(args.ocr_items)
    bubbles = detect_white_bubbles(image)
    matches = match_bubbles(bubbles, ocr_items, width, height)

    result = {
        "imageWidth": width,
        "imageHeight": height,
        "bubbleCount": len(bubbles),
        "matchedCount": len(matches),
        "items": matches,
    }

    output_path = Path(args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(str(output_path))


if __name__ == "__main__":
    main()
