import importlib.util
import json
import os
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def has_module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def module_version(name: str):
    try:
        module = __import__(name)
        return getattr(module, "__version__", "unknown")
    except Exception:
        return None


def file_status(path: str, min_bytes: int = 1):
    abs_path = ROOT / path
    if not abs_path.exists():
        return {"available": False, "reason": "missing_file", "path": path}
    size = abs_path.stat().st_size
    if size < min_bytes:
        return {
            "available": False,
            "reason": "file_too_small",
            "path": path,
            "size": size,
        }
    return {"available": True, "path": path, "size": size}


def load_model_registry():
    registry_path = os.environ.get(
        "AUTOLABEL_MODEL_REGISTRY_PATH", "scripts/autolabel/models.json"
    )
    path = ROOT / registry_path
    if not path.exists():
        return None, {"available": False, "reason": "missing_registry", "path": registry_path}
    try:
        return json.loads(path.read_text(encoding="utf-8")), {
            "available": True,
            "path": registry_path,
        }
    except Exception as exc:
        return None, {
            "available": False,
            "reason": "invalid_registry",
            "path": registry_path,
            "error": str(exc),
        }


def registry_model(registry: dict | None, model_id: str):
    if not registry:
        return None
    for group in ("grounding", "segmentation"):
        for model in registry.get(group, []):
            if model.get("id") == model_id:
                return model
    return None


def check_sam_instance(registry: dict | None):
    model = registry_model(registry, "sam_vit_b")
    if not model:
        return {"available": False, "reason": "missing_registry_model"}
    checkpoint = ROOT / model.get("checkpointPath", "")
    if not checkpoint.exists():
        return {"available": False, "reason": "missing_checkpoint"}
    if not has_module("segment_anything"):
        return {"available": False, "reason": "missing_package"}
    try:
        from segment_anything import sam_model_registry

        model_type = model.get("modelType", "vit_b")
        sam = sam_model_registry[model_type](checkpoint=str(checkpoint))
        del sam
        return {
            "available": True,
            "modelType": model_type,
            "checkpointPath": model.get("checkpointPath", ""),
        }
    except Exception as exc:
        return {"available": False, "reason": "sam_instantiate_failed", "error": str(exc)}


def main():
    registry, registry_status = load_model_registry()
    torch_version = module_version("torch")
    cuda = False
    if has_module("torch"):
        import torch

        cuda = bool(torch.cuda.is_available())

    result = {
        "python": sys.version.split()[0],
        "device": "cuda" if cuda else "cpu",
        "packages": {
            "torch": {"available": has_module("torch"), "version": torch_version},
            "torchvision": {
                "available": has_module("torchvision"),
                "version": module_version("torchvision"),
            },
            "cv2": {"available": has_module("cv2"), "version": module_version("cv2")},
            "PIL": {"available": has_module("PIL"), "version": module_version("PIL")},
            "numpy": {"available": has_module("numpy"), "version": module_version("numpy")},
            "segment_anything": {"available": has_module("segment_anything")},
            "mobile_sam": {"available": has_module("mobile_sam")},
            "sam2": {"available": has_module("sam2")},
            "transformers": {"available": has_module("transformers")},
        },
        "models": {
            "sam_vit_b": file_status(
                "models/sam/sam_vit_b_01ec64.pth", 300 * 1024 * 1024
            ),
            "mobile_sam": file_status(
                "models/mobile-sam/mobile_sam.pt", 30 * 1024 * 1024
            ),
            "sam2_hiera_tiny": file_status(
                "models/sam2/sam2.1_hiera_tiny.pt", 1
            ),
            "grounding_dino_swin_t": file_status(
                "models/grounding-dino/groundingdino_swint_ogc.pth", 1
            ),
        },
        "registry": registry_status,
        "instantiation": {
            "sam_vit_b": check_sam_instance(registry),
        },
    }

    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
