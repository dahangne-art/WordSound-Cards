import argparse
import json
import math
import time
from pathlib import Path

import cv2


ROOT = Path(__file__).resolve().parents[2]


def resolve_path(value: str) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    return ROOT / path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--fps", type=float, default=6.0)
    parser.add_argument("--target-width", type=int, default=768)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    started_at = time.time()
    video_path = resolve_path(args.video)
    output_dir = resolve_path(args.output_dir)
    output_path = resolve_path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    warnings = []
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
      output_path.write_text(
          json.dumps(
              {
                  "ok": False,
                  "warnings": ["video_open_failed"],
                  "durationMs": int((time.time() - started_at) * 1000),
              },
              ensure_ascii=False,
              indent=2,
          ),
          encoding="utf-8",
      )
      return

    source_fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    step = max(1, int(round(source_fps / max(1.0, args.fps))))

    saved = []
    index = 0
    saved_index = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if index % step != 0:
            index += 1
            continue
        if args.target_width > 0 and frame.shape[1] > args.target_width:
            scale = args.target_width / float(frame.shape[1])
            next_height = max(1, int(round(frame.shape[0] * scale)))
            frame = cv2.resize(frame, (args.target_width, next_height), interpolation=cv2.INTER_AREA)
        frame_name = f"{saved_index:05d}.jpg"
        cv2.imwrite(str(output_dir / frame_name), frame)
        saved.append(frame_name)
        saved_index += 1
        index += 1

    cap.release()
    if not saved:
        warnings.append("no_frames_extracted")

    output_path.write_text(
        json.dumps(
            {
                "ok": True,
                "frames": saved,
                "frameCount": len(saved),
                "sourceFrameCount": frame_count,
                "sourceFps": source_fps,
                "fps": min(source_fps, args.fps),
                "width": width,
                "height": height,
                "warnings": warnings,
                "durationMs": int((time.time() - started_at) * 1000),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
