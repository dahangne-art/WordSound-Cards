import argparse
import json
import sys
from pathlib import Path

from PIL import Image
from rapidocr import RapidOCR


def as_list(value):
    if hasattr(value, "tolist"):
        return value.tolist()
    if isinstance(value, tuple):
        return [as_list(item) for item in value]
    if isinstance(value, list):
        return [as_list(item) for item in value]
    return value


def read_image_size(path: str):
    with Image.open(path) as image:
        return image.size


def normalize_poly(poly):
    points = as_list(poly) or []
    normalized = []
    for point in points:
        if not isinstance(point, list) or len(point) < 2:
            continue
        normalized.append([float(point[0]), float(point[1])])
    return normalized


def poly_to_box(poly):
    points = normalize_poly(poly)
    if not points:
        return None

    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    x1 = min(xs)
    y1 = min(ys)
    x2 = max(xs)
    y2 = max(ys)
    return {
        "x": x1,
        "y": y1,
        "w": max(0.0, x2 - x1),
        "h": max(0.0, y2 - y1),
        "x1": x1,
        "y1": y1,
        "x2": x2,
        "y2": y2,
    }


def build_parser():
    parser = argparse.ArgumentParser(
        description="Run RapidOCR on a vocabulary card and emit compact JSON."
    )
    parser.add_argument("image", help="Path to the image file.")
    parser.add_argument(
        "--output",
        "-o",
        help="Optional output JSON path. If omitted, JSON is printed to stdout.",
    )
    parser.add_argument("--lang", default="ch", help="Kept for script compatibility.")
    parser.add_argument(
        "--min-score",
        type=float,
        default=0.0,
        help="Drop OCR items below this recognition score.",
    )
    return parser


def get_word_boxes(word_result):
    words = []
    boxes = []
    for item in as_list(word_result) or []:
        if not isinstance(item, list) or len(item) < 3:
            continue
        word = str(item[0] or "").strip()
        if not word:
            continue
        words.append(word)
        boxes.append(normalize_poly(item[2]))
    return words, boxes


def run_ocr(args):
    image_path = str(Path(args.image).resolve())
    width, height = read_image_size(image_path)
    engine = RapidOCR()
    result = engine(image_path, return_word_box=True, text_score=args.min_score)

    texts = list(result.txts) if result.txts is not None else []
    scores = list(result.scores) if result.scores is not None else []
    polys = list(result.boxes) if result.boxes is not None else []
    word_results = list(result.word_results) if result.word_results is not None else []

    items = []
    for index, text in enumerate(texts):
        cleaned_text = str(text or "").strip()
        score = float(scores[index]) if index < len(scores) else 0.0
        if not cleaned_text or score < args.min_score:
            continue

        poly = normalize_poly(polys[index]) if index < len(polys) else []
        box = poly_to_box(poly)
        if not box:
            continue

        words, word_boxes = get_word_boxes(
            word_results[index] if index < len(word_results) else None
        )

        items.append(
            {
                "id": f"ocr_{index + 1:03d}",
                "text": cleaned_text,
                "score": score,
                "box": box,
                "poly": poly,
                "words": words,
                "wordBoxes": word_boxes,
            }
        )

    return {
        "inputPath": image_path,
        "imageWidth": width,
        "imageHeight": height,
        "ocrVersion": "RapidOCR-3.8.1-onnxruntime",
        "lang": args.lang,
        "items": items,
    }


def main():
    args = build_parser().parse_args()
    data = run_ocr(args)
    text = json.dumps(data, ensure_ascii=False, indent=2)

    if args.output:
        output_path = Path(args.output).resolve()
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(text, encoding="utf-8")
        print(str(output_path))
        return

    sys.stdout.write(text)


if __name__ == "__main__":
    main()
