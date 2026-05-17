import argparse
import json
import math
import time
from pathlib import Path

import cv2
import numpy as np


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


def normalize_box(box: dict) -> dict:
    x = clamp(float(box.get("x", 0.0)), 0.0, 1.0)
    y = clamp(float(box.get("y", 0.0)), 0.0, 1.0)
    w = clamp(float(box.get("w", 0.0)), 0.0, 1.0)
    h = clamp(float(box.get("h", 0.0)), 0.0, 1.0)
    return {"x": x, "y": y, "w": min(w, 1.0 - x), "h": min(h, 1.0 - y)}


def interpolate_box(start: dict, end: dict, ratio: float) -> dict:
    start = normalize_box(start)
    end = normalize_box(end or start)
    return normalize_box(
        {
            key: float(start[key]) + (float(end[key]) - float(start[key])) * ratio
            for key in ("x", "y", "w", "h")
        }
    )


def box_to_xyxy(box: dict, width: int, height: int):
    box = normalize_box(box)
    x1 = int(round(box["x"] * width))
    y1 = int(round(box["y"] * height))
    x2 = int(round((box["x"] + box["w"]) * width))
    y2 = int(round((box["y"] + box["h"]) * height))
    return np.array(
        [
            max(0, min(width - 1, x1)),
            max(0, min(height - 1, y1)),
            max(1, min(width, x2)),
            max(1, min(height, y2)),
        ],
        dtype=np.float32,
    )


def mask_bbox(mask: np.ndarray, width: int, height: int):
    ys, xs = np.where(mask > 0)
    if len(xs) == 0 or len(ys) == 0:
        return None
    x1 = int(xs.min())
    y1 = int(ys.min())
    x2 = int(xs.max()) + 1
    y2 = int(ys.max()) + 1
    return normalize_box(
        {
            "x": float(x1) / float(width),
            "y": float(y1) / float(height),
            "w": float(max(1, x2 - x1)) / float(width),
            "h": float(max(1, y2 - y1)) / float(height),
        }
    )


def mask_contour(mask: np.ndarray, width: int, height: int):
    binary = (mask > 0).astype(np.uint8)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    contour = max(contours, key=cv2.contourArea)
    epsilon = max(1.0, 0.01 * cv2.arcLength(contour, True))
    approx = cv2.approxPolyDP(contour, epsilon, True)
    points = []
    for point in approx.reshape(-1, 2)[:80]:
        points.append(
            {
                "x": clamp(float(point[0]) / float(width), 0.0, 1.0),
                "y": clamp(float(point[1]) / float(height), 0.0, 1.0),
            }
        )
    return points or None


def fallback_track(payload: dict, warnings: list[str], provider="bbox_interpolation"):
    fps = float(payload.get("fps", 6) or 6)
    frame_count = int(payload.get("frameCount") or max(2, int(round(fps * 2))))
    width = int(payload.get("width") or 1536)
    height = int(payload.get("height") or 864)
    objects = []
    for obj in payload.get("objects", [])[: int(payload.get("maxObjects") or 8)]:
        frames = []
        for index in range(frame_count):
            ratio = 0 if frame_count <= 1 else index / float(frame_count - 1)
            bbox = interpolate_box(obj.get("startBox", {}), obj.get("endBox") or obj.get("startBox", {}), ratio)
            frames.append(
                {
                    "frameIndex": index,
                    "t": ratio,
                    "visible": True,
                    "bbox": bbox,
                    "score": 0.35,
                }
            )
        objects.append(
            {
                "hotspotId": obj.get("hotspotId", "object"),
                "label": obj.get("label", "object"),
                "frames": frames,
            }
        )
    return {
        "results": {
            "transitionId": payload["transitionId"],
            "videoUrl": payload.get("videoUrl", ""),
            "fps": fps,
            "frameCount": frame_count,
            "width": width,
            "height": height,
            "objects": objects,
            "diagnostics": {
                "provider": provider,
                "durationMs": 0,
                "warnings": warnings,
            },
        },
        "warnings": warnings,
        "durationMs": 0,
    }


def try_sam2_video(payload: dict, warnings: list[str]):
    import torch
    from sam2.build_sam import build_sam2_video_predictor

    video_path = resolve_path(payload["framesDir"])
    checkpoint = resolve_path(payload["model"]["checkpointPath"])
    config_path = payload["model"].get("configPath", "models/sam2/sam2.1_hiera_t.yaml")
    config_name = (
        "configs/sam2.1/sam2.1_hiera_t.yaml"
        if str(config_path).endswith("sam2.1_hiera_t.yaml")
        else config_path
    )
    if not checkpoint.exists():
        raise FileNotFoundError(f"missing_checkpoint:{checkpoint}")

    frame_names = sorted(
        [
            item.name
            for item in video_path.iterdir()
            if item.suffix.lower() in [".jpg", ".jpeg"]
        ]
    )
    if not frame_names:
        raise RuntimeError("no_frames_for_tracking")
    first = cv2.imread(str(video_path / frame_names[0]))
    if first is None:
        raise RuntimeError("first_frame_read_failed")
    height, width = first.shape[:2]

    device = "cpu"
    predictor = build_sam2_video_predictor(
        config_name,
        ckpt_path=str(checkpoint),
        device=device,
        vos_optimized=False,
    )
    inference_state = predictor.init_state(video_path=str(video_path))

    object_by_id = {}
    max_objects = int(payload.get("maxObjects") or 8)
    for obj_index, obj in enumerate(payload.get("objects", [])[:max_objects], start=1):
        box = box_to_xyxy(obj.get("startBox", {}), width, height)
        start_mask_path = obj.get("startMaskPath")
        with torch.inference_mode():
            if start_mask_path:
                mask_path = resolve_path(str(start_mask_path))
                if mask_path.exists():
                    mask_image = cv2.imread(str(mask_path), cv2.IMREAD_UNCHANGED)
                    if mask_image is not None:
                        alpha = mask_image[:, :, 3] if mask_image.ndim == 3 and mask_image.shape[2] >= 4 else mask_image
                        alpha = cv2.resize(alpha, (width, height), interpolation=cv2.INTER_NEAREST)
                        predictor.add_new_mask(
                            inference_state=inference_state,
                            frame_idx=0,
                            obj_id=obj_index,
                            mask=alpha > 8,
                        )
                    else:
                        warnings.append(f"start_mask_read_failed:{obj.get('hotspotId', obj_index)}")
                        predictor.add_new_points_or_box(
                            inference_state=inference_state,
                            frame_idx=0,
                            obj_id=obj_index,
                            box=box,
                        )
                else:
                    warnings.append(f"start_mask_missing:{obj.get('hotspotId', obj_index)}")
                    predictor.add_new_points_or_box(
                        inference_state=inference_state,
                        frame_idx=0,
                        obj_id=obj_index,
                        box=box,
                    )
            else:
                predictor.add_new_points_or_box(
                    inference_state=inference_state,
                    frame_idx=0,
                    obj_id=obj_index,
                    box=box,
                )
        object_by_id[obj_index] = obj

    frame_masks = {obj_index: {} for obj_index in object_by_id}
    with torch.inference_mode():
        for out_frame_idx, out_obj_ids, out_mask_logits in predictor.propagate_in_video(inference_state):
            for i, out_obj_id in enumerate(out_obj_ids):
                mask = (out_mask_logits[i] > 0.0).cpu().numpy().astype(np.uint8)
                if mask.ndim == 3:
                    mask = mask[0]
                frame_masks[int(out_obj_id)][int(out_frame_idx)] = mask

    objects = []
    fps = float(payload.get("fps", 6) or 6)
    for obj_index, source_obj in object_by_id.items():
        frames = []
        masks = frame_masks.get(obj_index, {})
        for index in range(len(frame_names)):
            ratio = 0 if len(frame_names) <= 1 else index / float(len(frame_names) - 1)
            mask = masks.get(index)
            bbox = mask_bbox(mask, width, height) if mask is not None else None
            if bbox is None:
                bbox = interpolate_box(
                    source_obj.get("startBox", {}),
                    source_obj.get("endBox") or source_obj.get("startBox", {}),
                    ratio,
                )
            frame = {
                "frameIndex": index,
                "t": ratio,
                "visible": True,
                "bbox": bbox,
                "score": 0.7 if mask is not None else 0.35,
            }
            if mask is not None:
                contour = mask_contour(mask, width, height)
                if contour:
                    frame["contour"] = contour
            frames.append(frame)
        objects.append(
            {
                "hotspotId": source_obj.get("hotspotId", "object"),
                "label": source_obj.get("label", "object"),
                "frames": frames,
            }
        )

    return {
        "transitionId": payload["transitionId"],
        "videoUrl": payload.get("videoUrl", ""),
        "fps": fps,
        "frameCount": len(frame_names),
        "width": int(payload.get("width") or width),
        "height": int(payload.get("height") or height),
        "objects": objects,
        "diagnostics": {
            "provider": "sam2_video",
            "durationMs": 0,
            "warnings": warnings,
        },
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    started_at = time.time()
    payload = json.loads(resolve_path(args.input).read_text(encoding="utf-8"))
    output_path = resolve_path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    warnings = []

    try:
        import importlib.util

        if importlib.util.find_spec("sam2") is None:
            raise RuntimeError("missing_sam2_package")
        result = try_sam2_video(payload, warnings)
        duration_ms = int((time.time() - started_at) * 1000)
        result["diagnostics"]["durationMs"] = duration_ms
        output = {
            "results": result,
            "warnings": warnings,
            "durationMs": duration_ms,
        }
    except Exception as exc:
        warnings.append(f"sam2_video_failed:{str(exc)[:180]}")
        output = fallback_track(payload, warnings, provider="bbox_interpolation")
        output["durationMs"] = int((time.time() - started_at) * 1000)
        output["results"]["diagnostics"]["durationMs"] = output["durationMs"]

    output_path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"provider": output["results"]["diagnostics"]["provider"], "warnings": warnings}, ensure_ascii=False))


if __name__ == "__main__":
    main()
