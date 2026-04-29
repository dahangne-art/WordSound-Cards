import argparse
import json
import sys
from pathlib import Path

from PIL import Image
from paddleocr import PaddleOCR


def as_list(value):
    if hasattr(value, "tolist"):
        return value.tolist()
    if isinstance(value, list):
        return [as_list(item) for item in value]
    return value


def read_image_size(path: str):
    with Image.open(path) as image:
        return image.size


def normalize_box(box):
    values = [float(item) for item in as_list(box)]
    if len(values) < 4:
        return None

    x1, y1, x2, y2 = values[:4]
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
        description="Run PaddleOCR on a vocabulary card and emit compact JSON."
    )
    parser.add_argument("image", help="Path to the image file.")
    parser.add_argument(
        "--output",
        "-o",
        help="Optional output JSON path. If omitted, JSON is printed to stdout.",
    )
    parser.add_argument("--lang", default="en", help="OCR language, default: en.")
    parser.add_argument(
        "--ocr-version",
        default="PP-OCRv5",
        choices=["PP-OCRv3", "PP-OCRv4", "PP-OCRv5"],
        help="PaddleOCR model version.",
    )
    parser.add_argument("--device", default="cpu", help="Paddle device, default: cpu.")
    parser.add_argument(
        "--min-score",
        type=float,
        default=0.0,
        help="Drop OCR items below this recognition score.",
    )
    parser.add_argument(
        "--enable-mkldnn",
        action="store_true",
        help="Enable MKL-DNN. Keep disabled on this Windows CPU setup.",
    )
    parser.add_argument(
        "--use-preprocessor",
        action="store_true",
        help="Enable document orientation and unwarping preprocessor.",
    )
    parser.add_argument(
        "--use-textline-orientation",
        action="store_true",
        help="Enable textline orientation classification.",
    )
    return parser


def run_ocr(args):
    image_path = str(Path(args.image).resolve())
    width, height = read_image_size(image_path)
    ocr = PaddleOCR(
        lang=args.lang,
        ocr_version=args.ocr_version,
        device=args.device,
        enable_mkldnn=args.enable_mkldnn,
        use_doc_orientation_classify=args.use_preprocessor,
        use_doc_unwarping=args.use_preprocessor,
        use_textline_orientation=args.use_textline_orientation,
        return_word_box=True,
    )
    result = ocr.predict(image_path, return_word_box=True)
    page = result[0] if result else {}

    texts = list(page.get("rec_texts", []))
    scores = as_list(page.get("rec_scores", [])) or []
    boxes = as_list(page.get("rec_boxes", [])) or []
    polys = as_list(page.get("rec_polys", [])) or []
    word_boxes = as_list(page.get("text_word_boxes", [])) or []
    words = as_list(page.get("text_word", [])) or []

    items = []
    for index, text in enumerate(texts):
        cleaned_text = str(text or "").strip()
        score = float(scores[index]) if index < len(scores) else 0.0
        if not cleaned_text or score < args.min_score:
            continue

        box = normalize_box(boxes[index]) if index < len(boxes) else None
        if not box:
            continue

        items.append(
            {
                "id": f"ocr_{index + 1:03d}",
                "text": cleaned_text,
                "score": score,
                "box": box,
                "poly": polys[index] if index < len(polys) else None,
                "words": words[index] if index < len(words) else None,
                "wordBoxes": word_boxes[index] if index < len(word_boxes) else None,
            }
        )

    return {
        "inputPath": image_path,
        "imageWidth": width,
        "imageHeight": height,
        "ocrVersion": args.ocr_version,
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
