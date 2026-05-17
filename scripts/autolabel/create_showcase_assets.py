import argparse
import json
import shutil
import subprocess
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np


ROOT = Path(__file__).resolve().parents[2]

# Legacy fallback only.
#
# The production showcase now uses AI-generated detail frames under
# public/layer-demo-showcase/security-tray/detail-frames and Kling transitions
# under public/layer-demo-showcase/security-tray/transitions. This script is kept
# for local fallback asset generation, not for final OpenFlipbook tail frames.


def resolve_path(value: str) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    return ROOT / path


def read_image(path: Path):
    image = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if image is None:
        raise FileNotFoundError(f"image_read_failed:{path}")
    return image


def read_mask(path: Path | None):
    if not path:
        return None
    mask = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if mask is None:
        return None
    return mask


def clamp(value: float, min_value: float, max_value: float):
    return max(min_value, min(max_value, value))


def smoothstep(t: float):
    return t * t * (3 - 2 * t)


def crop_box_region(bbox: dict, padding: float, target_ratio: float = 16 / 9):
    x = float(bbox["x"])
    y = float(bbox["y"])
    bw = float(bbox["w"])
    bh = float(bbox["h"])
    cx = x + bw / 2
    cy = y + bh / 2
    side_w = max(bw * (1 + padding * 2), 0.35)
    side_h = max(bh * (1 + padding * 2), 0.35)
    if side_w / max(side_h, 0.001) < target_ratio:
        side_w = side_h * target_ratio
    else:
        side_h = side_w / target_ratio
    x1 = clamp(cx - side_w / 2, 0, 1 - min(side_w, 1))
    y1 = clamp(cy - side_h / 2, 0, 1 - min(side_h, 1))
    x2 = clamp(x1 + side_w, 0, 1)
    y2 = clamp(y1 + side_h, 0, 1)
    return x1, y1, x2, y2


def crop_region(image, region):
    h, w = image.shape[:2]
    x1, y1, x2, y2 = region
    return image[
        int(round(y1 * h)) : int(round(y2 * h)),
        int(round(x1 * w)) : int(round(x2 * w)),
    ]


def crop_box(image, bbox: dict, padding: float):
    return crop_region(image, crop_box_region(bbox, padding))


def resize_fill(image, width: int, height: int):
    src_h, src_w = image.shape[:2]
    src_ratio = src_w / max(1, src_h)
    target_ratio = width / max(1, height)
    if src_ratio > target_ratio:
        crop_w = int(round(src_h * target_ratio))
        x1 = max(0, (src_w - crop_w) // 2)
        image = image[:, x1 : x1 + crop_w]
    elif src_ratio < target_ratio:
        crop_h = int(round(src_w / target_ratio))
        y1 = max(0, (src_h - crop_h) // 2)
        image = image[y1 : y1 + crop_h, :]
    return cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA)


def zoom_frame(image, scale: float, shift_x: float = 0, shift_y: float = 0):
    h, w = image.shape[:2]
    crop_w = max(1, int(round(w / scale)))
    crop_h = max(1, int(round(h / scale)))
    max_x = w - crop_w
    max_y = h - crop_h
    x1 = int(round(max_x / 2 + shift_x * max_x / 2))
    y1 = int(round(max_y / 2 + shift_y * max_y / 2))
    x1 = max(0, min(max_x, x1))
    y1 = max(0, min(max_y, y1))
    crop = image[y1 : y1 + crop_h, x1 : x1 + crop_w]
    return cv2.resize(crop, (w, h), interpolation=cv2.INTER_LINEAR)


def overlay_label(image, title: str, subtitle: str):
    result = image.copy()
    h, w = result.shape[:2]
    band_h = int(h * 0.18)
    overlay = result.copy()
    cv2.rectangle(overlay, (0, h - band_h), (w, h), (18, 24, 28), -1)
    result = cv2.addWeighted(overlay, 0.62, result, 0.38, 0)
    cv2.putText(
        result,
        title[:36],
        (36, h - band_h + 58),
        cv2.FONT_HERSHEY_SIMPLEX,
        1.4,
        (255, 255, 255),
        3,
        cv2.LINE_AA,
    )
    cv2.putText(
        result,
        subtitle[:58],
        (38, h - band_h + 112),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.72,
        (232, 236, 239),
        2,
        cv2.LINE_AA,
    )
    return result


def apply_mask_emphasis(base, mask):
    if mask is None:
        return base
    mask = cv2.resize(mask, (base.shape[1], base.shape[0]), interpolation=cv2.INTER_NEAREST)
    alpha = (mask.astype(np.float32) / 255.0)[:, :, None]
    dim = (base * 0.62 + np.array([36, 33, 28], dtype=np.float32) * 0.38).astype(np.uint8)
    warm = np.full_like(base, (24, 116, 234))
    emphasized = cv2.addWeighted(base, 0.82, warm, 0.18, 0)
    return (emphasized.astype(np.float32) * alpha + dim.astype(np.float32) * (1 - alpha)).astype(np.uint8)


def write_h264(frames, output_path: Path, fps: int):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg_missing")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="openflipbook-showcase-") as temp_dir:
        temp_path = Path(temp_dir)
        for index, frame in enumerate(frames):
            cv2.imwrite(str(temp_path / f"frame_{index:05d}.png"), frame)
        command = [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-framerate",
            str(fps),
            "-i",
            str(temp_path / "frame_%05d.png"),
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
        result = subprocess.run(command, cwd=str(ROOT), text=True, capture_output=True)
        if result.returncode != 0:
            raise RuntimeError(result.stderr[-500:])


def make_loop_video(image, output_path: Path, duration_ms: int, fps: int):
    frame_count = max(12, int(round(duration_ms / 1000 * fps)))
    frames = []
    for index in range(frame_count):
        t = index / max(1, frame_count - 1)
        pulse = np.sin(t * np.pi * 2)
        scale = 1.02 + 0.025 * pulse
        shift_x = 0.25 * np.sin(t * np.pi * 2)
        shift_y = 0.15 * np.cos(t * np.pi * 2)
        frame = zoom_frame(image, scale, shift_x, shift_y)
        frames.append(frame)
    write_h264(frames, output_path, fps)


def make_transition_video(start, end, output_path: Path, duration_ms: int, fps: int):
    frame_count = max(12, int(round(duration_ms / 1000 * fps)))
    frames = []
    for index in range(frame_count):
        t = index / max(1, frame_count - 1)
        eased = smoothstep(t)
        start_frame = zoom_frame(start, 1 + eased * 0.2)
        end_frame = zoom_frame(end, 0.9 + eased * 0.1)
        frames.append(cv2.addWeighted(start_frame, 1 - eased, end_frame, eased, 0))
    write_h264(frames, output_path, fps)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--session", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--summary", required=True)
    parser.add_argument("--fps", type=int, default=12)
    parser.add_argument("--loop-ms", type=int, default=2400)
    parser.add_argument("--transition-ms", type=int, default=1800)
    args = parser.parse_args()

    started_at = time.time()
    session_path = resolve_path(args.session)
    output_dir = resolve_path(args.output_dir)
    summary_path = resolve_path(args.summary)
    output_dir.mkdir(parents=True, exist_ok=True)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    data = json.loads(session_path.read_text(encoding="utf-8"))
    root = data["session"]["nodes"][data["session"]["rootNodeId"]]
    root_image = resize_fill(read_image(resolve_path("public" + root["imageUrl"])), 1536, 864)
    cv2.imwrite(str(output_dir / "root.png"), root_image)

    make_loop_video(root_image, output_dir / "root-loop.mp4", args.loop_ms, args.fps)

    assets = []
    for hotspot in root["hotspots"]:
      bbox = hotspot.get("mask", {}).get("bbox") or hotspot["bbox"]
      crop_region_box = crop_box_region(bbox, 0.32)
      detail_image = resize_fill(crop_region(root_image, crop_region_box), 1536, 864)
      mask_url = hotspot.get("mask", {}).get("maskUrl")
      mask_path = resolve_path("public" + mask_url) if mask_url else None
      root_mask = read_mask(mask_path)
      detail_mask = crop_region(root_mask, crop_region_box) if root_mask is not None else None
      detail_image = apply_mask_emphasis(detail_image, detail_mask)
      detail = hotspot.get("detail") or {}
      title = detail.get("nextPageTitle") or detail.get("title") or hotspot["label"]
      subtitle = hotspot.get("sentence") or hotspot.get("zh") or hotspot["zhLabel"]
      detail_image = overlay_label(detail_image, title, subtitle)

      stem = hotspot["id"]
      detail_path = output_dir / f"{stem}-detail.png"
      loop_path = output_dir / f"{stem}-loop.mp4"
      transition_path = output_dir / f"{stem}-transition.mp4"
      cv2.imwrite(str(detail_path), detail_image)
      make_loop_video(detail_image, loop_path, args.loop_ms, args.fps)
      make_transition_video(root_image, detail_image, transition_path, args.transition_ms, args.fps)
      assets.append(
          {
              "hotspotId": hotspot["id"],
              "detailImage": f"{stem}-detail.png",
              "loopVideo": f"{stem}-loop.mp4",
              "transitionVideo": f"{stem}-transition.mp4",
          }
      )

    summary_path.write_text(
        json.dumps(
            {
                "ok": True,
                "deprecated": True,
                "deprecatedReason": (
                    "Legacy fallback only. Formal showcase uses "
                    "detail-frames/*.png and transitions/*.mp4."
                ),
                "durationMs": int((time.time() - started_at) * 1000),
                "assets": assets,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(json.dumps({"ok": True, "assetCount": len(assets)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
