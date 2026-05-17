import argparse
import json
import os
from pathlib import Path

import torch


ROOT = Path(__file__).resolve().parents[2]


def resolve_path(value: str) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    return ROOT / path


def cxcywh_to_xywh(box, width: int, height: int):
    cx, cy, w, h = [float(v) for v in box]
    x = max(0.0, cx - w / 2.0)
    y = max(0.0, cy - h / 2.0)
    x2 = min(1.0, cx + w / 2.0)
    y2 = min(1.0, cy + h / 2.0)
    return {
        "x": x,
        "y": y,
        "w": max(0.0, x2 - x),
        "h": max(0.0, y2 - y),
    }

def build_caption(phrase, aliases):
    caption_parts = []
    for item in [phrase, *aliases]:
        value = str(item or "").strip()
        if value and value not in caption_parts:
            caption_parts.append(value)
    return " . ".join(caption_parts)


def detect_caption(model, image_tensor, caption, width, height, payload):
    from groundingdino.util.inference import predict

    boxes, logits, phrases = predict(
        model=model,
        image=image_tensor,
        caption=caption,
        box_threshold=float(payload.get("boxThreshold", 0.25)),
        text_threshold=float(payload.get("textThreshold", 0.25)),
        device=payload["device"],
    )
    results = []
    for box, logit, label in zip(boxes.tolist(), logits.tolist(), phrases):
        bbox = cxcywh_to_xywh(box, width, height)
        if bbox["w"] <= 0 or bbox["h"] <= 0:
            continue
        results.append(
            {
                "bbox": bbox,
                "confidence": float(logit),
                "label": str(label),
            }
        )
    results.sort(key=lambda item: item["confidence"], reverse=True)
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    payload = json.loads(resolve_path(args.input).read_text(encoding="utf-8"))
    warnings = []
    results = []
    batch_results = {}
    try:
        # The fast tokenizer can crash the Windows CPU runtime with an access
        # violation before Python can raise an exception. Force the slow BERT
        # tokenizer before GroundingDINO builds its text encoder.
        os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
        from transformers import AutoTokenizer

        original_from_pretrained = AutoTokenizer.from_pretrained

        def slow_tokenizer_from_pretrained(*args, **kwargs):
            kwargs.setdefault("use_fast", False)
            return original_from_pretrained(*args, **kwargs)

        AutoTokenizer.from_pretrained = slow_tokenizer_from_pretrained

        from groundingdino.util.inference import load_image, load_model
        from PIL import Image

        image_path = resolve_path(payload["imagePath"])
        config_path = resolve_path(payload["configPath"])
        checkpoint_path = resolve_path(payload["checkpointPath"])
        phrase = str(payload.get("phrase") or "").strip()
        aliases = [str(item).strip() for item in payload.get("aliases", []) if str(item).strip()]
        caption = build_caption(phrase, aliases)
        items = payload.get("items")

        if not image_path.exists():
            raise FileNotFoundError(f"image not found: {image_path}")
        if not config_path.exists():
            raise FileNotFoundError(f"config not found: {config_path}")
        if not checkpoint_path.exists():
            raise FileNotFoundError(f"checkpoint not found: {checkpoint_path}")
        if not caption and not items:
            raise ValueError("empty grounding caption")

        width, height = Image.open(image_path).size
        device = "cuda" if torch.cuda.is_available() else "cpu"
        payload["device"] = device
        model = load_model(str(config_path), str(checkpoint_path), device=device)
        _, image_tensor = load_image(str(image_path))

        if isinstance(items, list):
            for item in items:
                item_id = str(item.get("id") or "").strip()
                if not item_id:
                    continue
                item_phrase = str(item.get("phrase") or "").strip()
                item_aliases = [
                    str(alias).strip()
                    for alias in item.get("aliases", [])
                    if str(alias).strip()
                ]
                item_caption = build_caption(item_phrase, item_aliases)
                if not item_caption:
                    batch_results[item_id] = {
                        "results": [],
                        "warnings": ["empty_grounding_caption"],
                    }
                    continue
                batch_results[item_id] = {
                    "results": detect_caption(
                        model, image_tensor, item_caption, width, height, payload
                    ),
                    "warnings": [],
                }
        else:
            results = detect_caption(
                model, image_tensor, caption, width, height, payload
            )
    except Exception as exc:
        warnings.append(f"grounding_dino_failed:{exc}")

    output = {"results": results, "batchResults": batch_results, "warnings": warnings}
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(
        json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        json.dumps(
            {"resultCount": len(results), "warnings": output["warnings"]},
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
