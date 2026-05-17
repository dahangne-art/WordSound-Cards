import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mask")
    args = parser.parse_args()
    image = Image.open(Path(args.mask)).convert("RGBA")
    alpha = np.array(image)[:, :, 3]
    result = {
        "width": image.width,
        "height": image.height,
        "areaRatio": float(np.count_nonzero(alpha > 8)) / float(image.width * image.height),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
