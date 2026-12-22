import json
import os
from pathlib import Path


def _load_port_from_root(default_port: int = 8300) -> int:
    here = Path(__file__).resolve()
    candidates = [
        here.parents[4] / "ports.json" if len(here.parents) > 4 else None,
        here.parents[3] / "ports.json" if len(here.parents) > 3 else None,
        Path.cwd() / "ports.json",
        Path.cwd().parent / "ports.json",
        Path.cwd().parent.parent / "ports.json",
    ]
    for candidate in candidates:
        if candidate is None:
            continue
        try:
            if candidate.exists():
                data = json.loads(candidate.read_text(encoding="utf-8"))
                return int(data.get("image", default_port))
        except Exception:
            pass
    return default_port


IMAGE_PORT: int = int(os.environ.get("IMAGE_PORT") or _load_port_from_root(8300))
LAMA_MODEL_PATH: str = os.environ.get("LAMA_MODEL_PATH", "D:/model/image/lama_fp32.onnx")
LAMA_IDLE_UNLOAD_SECONDS: int = max(
    10, int(os.environ.get("LAMA_IDLE_UNLOAD_SECONDS", "90"))
)
LAMA_REQUIRE_CUDA: bool = os.environ.get("LAMA_REQUIRE_CUDA", "true").lower() != "false"
MIN_VALID_MODEL_BYTES: int = 10 * 1024 * 1024
