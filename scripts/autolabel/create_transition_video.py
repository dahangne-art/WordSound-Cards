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


def center_crop_resize(image, width: int, height: int):
    source_h, source_w = image.shape[:2]
    source_ratio = source_w / max(1, source_h)
    target_ratio = width / max(1, height)
    if source_ratio > target_ratio:
        crop_w = int(round(source_h * target_ratio))
        x1 = max(0, (source_w - crop_w) // 2)
        image = image[:, x1 : x1 + crop_w]
    elif source_ratio < target_ratio:
        crop_h = int(round(source_w / target_ratio))
        y1 = max(0, (source_h - crop_h) // 2)
        image = image[y1 : y1 + crop_h, :]
    return cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA)


def zoom(image, scale: float):
    height, width = image.shape[:2]
    scaled_width = max(1, int(round(width / scale)))
    scaled_height = max(1, int(round(height / scale)))
    x1 = max(0, (width - scaled_width) // 2)
    y1 = max(0, (height - scaled_height) // 2)
    crop = image[y1 : y1 + scaled_height, x1 : x1 + scaled_width]
    return cv2.resize(crop, (width, height), interpolation=cv2.INTER_LINEAR)


def smoothstep(t: float):
    return t * t * (3 - 2 * t)


def build_frames(start_image, end_image, frame_count: int):
    frames = []
    for index in range(frame_count):
        t = 0 if frame_count <= 1 else index / float(frame_count - 1)
        eased = smoothstep(t)
        start_frame = zoom(start_image, 1.0 + eased * 0.08)
        end_frame = zoom(end_image, 0.94 + eased * 0.06)
        frames.append(cv2.addWeighted(start_frame, 1.0 - eased, end_frame, eased, 0))
    return frames


def write_h264_with_ffmpeg(frames, output_path: Path, fps: int):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False

    with TemporaryDirectory(prefix="layer-demo-frames-") as temp_dir:
        temp_path = Path(temp_dir)
        for index, frame in enumerate(frames):
            frame_path = temp_path / f"frame_{index:05d}.png"
            if not cv2.imwrite(str(frame_path), frame):
                raise RuntimeError(f"frame_write_failed:{frame_path}")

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
        result = subprocess.run(
            command,
            cwd=str(ROOT),
            text=True,
            capture_output=True,
            check=False,
        )
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg_h264_failed:{result.stderr.strip()[-300:]}")
    return True


def write_mp4v_with_opencv(frames, output_path: Path, fps: int, width: int, height: int):
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(output_path), fourcc, float(fps), (width, height))
    if not writer.isOpened():
        raise RuntimeError("video_writer_open_failed")
    for frame in frames:
        writer.write(frame)
    writer.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", required=True)
    parser.add_argument("--end", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--duration-ms", type=int, default=2000)
    parser.add_argument("--fps", type=int, default=12)
    parser.add_argument("--width", type=int, default=1536)
    parser.add_argument("--height", type=int, default=864)
    parser.add_argument("--summary", required=True)
    args = parser.parse_args()

    started_at = time.time()
    output_path = resolve_path(args.output)
    summary_path = resolve_path(args.summary)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    width = max(160, int(args.width))
    height = max(90, int(args.height))
    fps = max(6, int(args.fps))
    frame_count = max(8, int(round(max(500, args.duration_ms) / 1000 * fps)))

    start_image = center_crop_resize(read_image(resolve_path(args.start)), width, height)
    end_image = center_crop_resize(read_image(resolve_path(args.end)), width, height)
    frames = build_frames(start_image, end_image, frame_count)

    codec = "h264"
    try:
        wrote_h264 = write_h264_with_ffmpeg(frames, output_path, fps)
        if not wrote_h264:
            codec = "mp4v"
            write_mp4v_with_opencv(frames, output_path, fps, width, height)
    except Exception:
        codec = "mp4v"
        write_mp4v_with_opencv(frames, output_path, fps, width, height)

    summary_path.write_text(
        json.dumps(
            {
                "ok": True,
                "outputPath": str(output_path.relative_to(ROOT)).replace("\\", "/"),
                "codec": codec,
                "frameCount": frame_count,
                "fps": fps,
                "width": width,
                "height": height,
                "durationMs": int((time.time() - started_at) * 1000),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(json.dumps({"frameCount": frame_count, "fps": fps, "codec": codec}, ensure_ascii=False))


if __name__ == "__main__":
    main()
