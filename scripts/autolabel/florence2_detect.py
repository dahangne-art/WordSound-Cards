import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    output = {
        "results": [],
        "warnings": ["florence2_worker_placeholder_no_model_runtime"],
    }
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(
        json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps({"resultCount": 0, "warnings": output["warnings"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
