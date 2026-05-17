import argparse
import json
import math
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[2]


def resolve_path(value: str) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    return ROOT / path


def clamp(value: float, low: float, high: float) -> float:
    if not math.isfinite(value):
        return low
    return max(low, min(high, value))


def box_to_xyxy(box, width: int, height: int):
    x = clamp(float(box["x"]), 0.0, 1.0)
    y = clamp(float(box["y"]), 0.0, 1.0)
    w = clamp(float(box["w"]), 0.0, 1.0)
    h = clamp(float(box["h"]), 0.0, 1.0)
    x1 = int(round(x * width))
    y1 = int(round(y * height))
    x2 = int(round(min(1.0, x + w) * width))
    y2 = int(round(min(1.0, y + h) * height))
    x1 = max(0, min(width - 1, x1))
    y1 = max(0, min(height - 1, y1))
    x2 = max(x1 + 1, min(width, x2))
    y2 = max(y1 + 1, min(height, y2))
    return np.array([x1, y1, x2, y2], dtype=np.float32)


def mask_component_count(mask: np.ndarray, min_area: int):
    binary = (mask > 0).astype(np.uint8)
    count, _, stats, _ = cv2.connectedComponentsWithStats(binary, 8)
    components = 0
    for label in range(1, count):
        if int(stats[label, cv2.CC_STAT_AREA]) >= min_area:
            components += 1
    return components


def mask_bbox(mask_alpha: np.ndarray, width: int, height: int):
    ys, xs = np.where(mask_alpha > 8)
    if len(xs) == 0 or len(ys) == 0:
        return None
    x1 = int(xs.min())
    y1 = int(ys.min())
    x2 = int(xs.max()) + 1
    y2 = int(ys.max()) + 1
    return {
        "x": float(x1) / float(width),
        "y": float(y1) / float(height),
        "w": float(max(1, x2 - x1)) / float(width),
        "h": float(max(1, y2 - y1)) / float(height),
    }


def mask_contour(mask_alpha: np.ndarray, width: int, height: int):
    binary = (mask_alpha > 8).astype(np.uint8)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    contour = max(contours, key=cv2.contourArea)
    epsilon = max(1.0, 0.008 * cv2.arcLength(contour, True))
    approx = cv2.approxPolyDP(contour, epsilon, True)
    points = []
    for point in approx.reshape(-1, 2):
        x, y = point
        points.append(
            {
                "x": min(1.0, max(0.0, float(x) / float(width))),
                "y": min(1.0, max(0.0, float(y) / float(height))),
            }
        )
    return points if len(points) >= 3 else None


def box_iou(a: dict, b: dict):
    left = max(float(a["x"]), float(b["x"]))
    top = max(float(a["y"]), float(b["y"]))
    right = min(float(a["x"]) + float(a["w"]), float(b["x"]) + float(b["w"]))
    bottom = min(float(a["y"]) + float(a["h"]), float(b["y"]) + float(b["h"]))
    width = max(0.0, right - left)
    height = max(0.0, bottom - top)
    intersection = width * height
    if intersection <= 0:
        return 0.0
    area_a = float(a["w"]) * float(a["h"])
    area_b = float(b["w"]) * float(b["h"])
    return intersection / max(0.000001, area_a + area_b - intersection)


def edge_touch_ratio(mask_alpha: np.ndarray):
    active = mask_alpha > 8
    active_count = int(np.count_nonzero(active))
    if active_count == 0:
        return 0.0
    border_count = int(
        np.count_nonzero(active[0, :])
        + np.count_nonzero(active[-1, :])
        + np.count_nonzero(active[:, 0])
        + np.count_nonzero(active[:, -1])
    )
    return float(border_count) / float(active_count)


def keep_largest_component(mask: np.ndarray, min_area: int):
    binary = (mask > 0).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(binary, 8)
    if count <= 1:
        return binary

    best_label = 0
    best_area = 0
    for label in range(1, count):
        area = int(stats[label, cv2.CC_STAT_AREA])
        if area > best_area:
            best_area = area
            best_label = label

    if best_area < min_area:
        return np.zeros_like(binary)
    return (labels == best_label).astype(np.uint8)


def fill_holes(mask: np.ndarray):
    binary = (mask > 0).astype(np.uint8)
    h, w = binary.shape[:2]
    flood = binary.copy()
    flood_mask = np.zeros((h + 2, w + 2), np.uint8)
    cv2.floodFill(flood, flood_mask, (0, 0), 1)
    holes = 1 - flood
    return np.clip(binary + holes, 0, 1).astype(np.uint8)


def postprocess_mask(mask: np.ndarray, options: dict):
    min_area = int(options.get("minComponentArea", 64))
    mask = keep_largest_component(mask, min_area)
    mask = fill_holes(mask)

    erode_pixels = int(options.get("erodePixels", 0))
    if erode_pixels > 0:
        kernel = np.ones((erode_pixels * 2 + 1, erode_pixels * 2 + 1), np.uint8)
        mask = cv2.erode(mask, kernel, iterations=1)

    dilate_pixels = int(options.get("dilatePixels", 0))
    if dilate_pixels > 0:
        kernel = np.ones((dilate_pixels * 2 + 1, dilate_pixels * 2 + 1), np.uint8)
        mask = cv2.dilate(mask, kernel, iterations=1)

    alpha = (mask * 255).astype(np.uint8)
    blur_radius = int(options.get("blurRadius", 0))
    if blur_radius > 0:
        k = blur_radius * 2 + 1
        alpha = cv2.GaussianBlur(alpha, (k, k), 0)
    return alpha


def save_overlay(mask_alpha: np.ndarray, image_rgb: np.ndarray, output_path: Path, alpha_value: float):
    rgba = np.zeros((image_rgb.shape[0], image_rgb.shape[1], 4), dtype=np.uint8)
    rgba[:, :, 0] = 234
    rgba[:, :, 1] = 88
    rgba[:, :, 2] = 12
    rgba[:, :, 3] = np.clip(mask_alpha.astype(np.float32) * alpha_value, 0, 255).astype(
        np.uint8
    )
    binary = (mask_alpha > 8).astype(np.uint8)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contour_alpha = np.zeros(mask_alpha.shape, dtype=np.uint8)
    cv2.drawContours(contour_alpha, contours, -1, 255, 4)
    contour_pixels = contour_alpha > 0
    rgba[contour_pixels, 0] = 249
    rgba[contour_pixels, 1] = 115
    rgba[contour_pixels, 2] = 22
    rgba[contour_pixels, 3] = np.maximum(rgba[contour_pixels, 3], 235)
    Image.fromarray(rgba, "RGBA").save(output_path)


def save_cutout(mask_alpha: np.ndarray, image_rgb: np.ndarray, output_path: Path):
    rgba = np.zeros((image_rgb.shape[0], image_rgb.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = image_rgb
    rgba[:, :, 3] = mask_alpha
    Image.fromarray(rgba, "RGBA").save(output_path)


def mask_area_ratio(mask_alpha: np.ndarray):
    return float(np.count_nonzero(mask_alpha > 8)) / float(mask_alpha.shape[0] * mask_alpha.shape[1])


def try_load_sam(model: dict, device: str):
    try:
        import torch

        if model.get("id") == "sam2_hiera_tiny":
            from sam2.build_sam import build_sam2
            from sam2.sam2_image_predictor import SAM2ImagePredictor

            checkpoint = resolve_path(model["checkpointPath"])
            if not checkpoint.exists():
                return None, f"missing_checkpoint:{checkpoint}"
            config_path = model.get("configPath", "sam2/configs/sam2.1/sam2.1_hiera_t.yaml")
            # The sam2 package resolves configs relative to its package search path.
            config_name = (
                "configs/sam2.1/sam2.1_hiera_t.yaml"
                if str(config_path).endswith("sam2.1_hiera_t.yaml")
                else config_path
            )
            sam2 = build_sam2(config_name, ckpt_path=str(checkpoint), device=device)
            return SAM2ImagePredictor(sam2), None

        if model.get("id") == "mobile_sam":
            from mobile_sam import SamPredictor, sam_model_registry
        else:
            from segment_anything import SamPredictor, sam_model_registry

        checkpoint = resolve_path(model["checkpointPath"])
        if not checkpoint.exists():
            return None, f"missing_checkpoint:{checkpoint}"
        model_type = model.get("modelType", "vit_b")
        sam = sam_model_registry[model_type](checkpoint=str(checkpoint))
        sam.to(device=device)
        return SamPredictor(sam), None
    except Exception as exc:
        return None, f"sam_load_failed:{exc}"


def grabcut_mask(image_rgb: np.ndarray, box_xyxy: np.ndarray):
    image_bgr = cv2.cvtColor(image_rgb, cv2.COLOR_RGB2BGR)
    x1, y1, x2, y2 = [int(v) for v in box_xyxy.tolist()]
    rect = (x1, y1, max(1, x2 - x1), max(1, y2 - y1))
    mask = np.zeros(image_rgb.shape[:2], np.uint8)
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(image_bgr, mask, rect, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_RECT)
    return np.where((mask == 2) | (mask == 0), 0, 1).astype(np.uint8)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    started_at = time.time()
    input_path = resolve_path(args.input)
    output_path = resolve_path(args.output)
    payload = json.loads(input_path.read_text(encoding="utf-8"))

    image_path = resolve_path(payload["imagePath"])
    if not image_path.exists():
        raise FileNotFoundError(f"image not found: {image_path}")

    image_rgb = np.array(Image.open(image_path).convert("RGB"))
    height, width = image_rgb.shape[:2]
    output_dir = resolve_path(payload["outputDir"])
    output_dir.mkdir(parents=True, exist_ok=True)

    device = payload.get("device", "cpu")
    model = payload["model"]
    postprocess = payload.get("postprocess", {})
    predictor, sam_warning = try_load_sam(model, device)
    warnings = []
    if sam_warning:
        warnings.append(sam_warning)
        warnings.append("using_grabcut_fallback")
    if predictor is not None:
        predictor.set_image(image_rgb)

    results = []
    for hotspot in payload["hotspots"][:6]:
        item_started_at = time.time()
        hotspot_id = hotspot["id"]
        box_xyxy = box_to_xyxy(hotspot["box"], width, height)

        score = 0.0
        if predictor is not None:
            masks, scores, _ = predictor.predict(box=box_xyxy, multimask_output=True)
            index = int(np.argmax(scores))
            raw_mask = masks[index].astype(np.uint8)
            score = float(scores[index])
        else:
            raw_mask = grabcut_mask(image_rgb, box_xyxy)
            score = 0.35

        alpha = postprocess_mask(raw_mask, postprocess)
        bbox = mask_bbox(alpha, width, height)
        component_count = mask_component_count(alpha, int(postprocess.get("minComponentArea", 64)))
        bbox_coverage = box_iou(bbox, hotspot["box"]) if bbox is not None else 0.0
        mask_path = output_dir / f"{hotspot_id}-mask.png"
        cutout_path = output_dir / f"{hotspot_id}-cutout.png"
        save_overlay(alpha, image_rgb, mask_path, float(postprocess.get("alpha", 0.42)))
        save_cutout(alpha, image_rgb, cutout_path)
        results.append(
            {
                "hotspotId": hotspot_id,
                "maskPath": str(mask_path.relative_to(ROOT)).replace("\\", "/"),
                "cutoutPath": str(cutout_path.relative_to(ROOT)).replace("\\", "/"),
                "contour": mask_contour(alpha, width, height),
                "areaRatio": mask_area_ratio(alpha),
                "score": score,
                "bbox": bbox,
                "bboxCoverage": bbox_coverage,
                "edgeTouchRatio": edge_touch_ratio(alpha),
                "componentCount": component_count,
                "source": model.get("id", "sam_vit_b")
                if predictor is not None
                else "sam_vit_b",
                "durationMs": int((time.time() - item_started_at) * 1000),
            }
        )

    output = {
        "results": results,
        "warnings": warnings,
        "durationMs": int((time.time() - started_at) * 1000),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"resultCount": len(results), "warnings": warnings}, ensure_ascii=False))


if __name__ == "__main__":
    main()
