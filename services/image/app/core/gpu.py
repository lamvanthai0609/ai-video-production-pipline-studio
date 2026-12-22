import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

_dll_handles: List[Any] = []
_preloaded = False
_cached_device_name: Optional[str] = None
_device_name_checked = False


def preload_cuda_dlls() -> List[str]:
    """Register nvidia-*-cu12 DLL directories on Windows before importing onnxruntime."""
    global _preloaded
    added_dirs: List[str] = []

    if _preloaded:
        return added_dirs

    search_roots: List[Path] = []
    for sp in sys.path:
        if not sp:
            continue
        p = Path(sp) / "nvidia"
        if p.is_dir():
            search_roots.append(p)

    seen = set()
    for nvidia_root in search_roots:
        for sub in nvidia_root.iterdir():
            if not sub.is_dir():
                continue
            for folder_name in ("bin", "lib"):
                dll_dir = sub / folder_name
                if dll_dir.is_dir():
                    resolved = str(dll_dir.resolve())
                    if resolved in seen:
                        continue
                    seen.add(resolved)
                    if sys.platform == "win32" and hasattr(os, "add_dll_directory"):
                        try:
                            _dll_handles.append(os.add_dll_directory(resolved))
                        except OSError:
                            pass
                    current_path = os.environ.get("PATH", "")
                    if resolved not in current_path:
                        os.environ["PATH"] = f"{resolved}{os.pathsep}{current_path}"
                    added_dirs.append(resolved)

    try:
        import onnxruntime as ort

        if hasattr(ort, "preload_dlls"):
            ort.preload_dlls(cuda=True, cudnn=True)
    except Exception:
        pass

    _preloaded = True
    return added_dirs


def get_gpu_info() -> Dict[str, Any]:
    """Query basic GPU metadata via nvidia-smi without pulling in PyTorch."""
    global _cached_device_name, _device_name_checked
    info: Dict[str, Any] = {
        "available": False,
        "device_name": _cached_device_name,
        "vram_used_mb": None,
        "vram_total_mb": None,
    }
    try:
        proc = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            first_line = proc.stdout.strip().splitlines()[0]
            parts = [p.strip() for p in first_line.split(",")]
            if len(parts) >= 3:
                _cached_device_name = parts[0]
                _device_name_checked = True
                info["available"] = True
                info["device_name"] = parts[0]
                info["vram_used_mb"] = int(float(parts[1]))
                info["vram_total_mb"] = int(float(parts[2]))
    except Exception:
        if not _device_name_checked:
            _device_name_checked = True
    return info


def get_gpu_device_name() -> Optional[str]:
    if not _device_name_checked:
        return get_gpu_info().get("device_name")
    return _cached_device_name
