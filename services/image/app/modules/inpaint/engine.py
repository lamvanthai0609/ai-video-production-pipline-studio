import gc
import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import numpy as np

from app.core.config import (
    LAMA_IDLE_UNLOAD_SECONDS,
    LAMA_MODEL_PATH,
    LAMA_REQUIRE_CUDA,
    MIN_VALID_MODEL_BYTES,
)
from app.core.gpu import get_gpu_device_name, preload_cuda_dlls

LAMA_SIZE = 512
RGB_BYTE_LENGTH = LAMA_SIZE * LAMA_SIZE * 3
MASK_BYTE_LENGTH = LAMA_SIZE * LAMA_SIZE


class LamaEngine:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._session: Any = None
        self._loaded_model_path: Optional[str] = None
        self._provider: Optional[str] = None
        self._device_name: Optional[str] = None
        self._image_input_name: Optional[str] = None
        self._mask_input_name: Optional[str] = None
        self._output_name: Optional[str] = None
        self._last_used: float = 0.0
        self._load_error: Optional[str] = None
        self._stop_event = threading.Event()
        self._monitor_thread: Optional[threading.Thread] = None

    def start_idle_monitor(self) -> None:
        if self._monitor_thread and self._monitor_thread.is_alive():
            return
        self._stop_event.clear()
        self._monitor_thread = threading.Thread(
            target=self._idle_monitor_loop, name="lama-idle-monitor", daemon=True
        )
        self._monitor_thread.start()

    def stop_idle_monitor(self) -> None:
        self._stop_event.set()
        if self._monitor_thread and self._monitor_thread.is_alive():
            self._monitor_thread.join(timeout=2)
        self.unload()

    def _idle_monitor_loop(self) -> None:
        while not self._stop_event.wait(15.0):
            if self._session is None:
                continue
            elapsed = time.monotonic() - self._last_used
            if elapsed >= LAMA_IDLE_UNLOAD_SECONDS:
                with self._lock:
                    if self._session is not None and (
                        time.monotonic() - self._last_used >= LAMA_IDLE_UNLOAD_SECONDS
                    ):
                        print(
                            f"[LaMa GPU] Idle for {elapsed:.0f}s — unloading session to free VRAM."
                        )
                        self._release_locked()

    def _release_locked(self) -> bool:
        had_session = self._session is not None
        self._session = None
        self._loaded_model_path = None
        self._provider = None
        self._image_input_name = None
        self._mask_input_name = None
        self._output_name = None
        if had_session:
            gc.collect()
        return had_session

    def unload(self) -> bool:
        with self._lock:
            return self._release_locked()

    def _ensure_loaded_locked(self, model_path: str) -> None:
        resolved_path = os.path.normpath(model_path)
        if self._session is not None and self._loaded_model_path == resolved_path:
            return

        if self._session is not None:
            self._release_locked()

        p = Path(resolved_path)
        if not p.is_file() or p.stat().st_size <= MIN_VALID_MODEL_BYTES:
            self._load_error = f"Model LaMa không tồn tại hoặc không hợp lệ tại {resolved_path}"
            raise RuntimeError(self._load_error)

        preload_cuda_dlls()
        import onnxruntime as ort

        available_providers = ort.get_available_providers()
        cuda_available = "CUDAExecutionProvider" in available_providers
        if LAMA_REQUIRE_CUDA and not cuda_available:
            self._load_error = (
                f"CUDAExecutionProvider không khả dụng. Providers hiện có: {available_providers}"
            )
            raise RuntimeError(self._load_error)

        sess_options = ort.SessionOptions()
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        providers = []
        if cuda_available:
            providers.append(
                (
                    "CUDAExecutionProvider",
                    {
                        "device_id": 0,
                        "arena_extend_strategy": "kSameAsRequested",
                        "cudnn_conv_algo_search": "HEURISTIC",
                    },
                )
            )
        if not LAMA_REQUIRE_CUDA:
            providers.append("CPUExecutionProvider")

        try:
            session = ort.InferenceSession(
                resolved_path, sess_options=sess_options, providers=providers
            )
        except Exception as exc:
            self._load_error = f"Không khởi tạo được ONNX CUDA session: {exc}"
            raise RuntimeError(self._load_error) from exc

        active_providers = session.get_providers()
        if LAMA_REQUIRE_CUDA and "CUDAExecutionProvider" not in active_providers:
            self._load_error = (
                f"ONNX Runtime không kích hoạt được CUDAExecutionProvider (đang dùng {active_providers})"
            )
            raise RuntimeError(self._load_error)

        input_names = [inp.name for inp in session.get_inputs()]
        output_names = [out.name for out in session.get_outputs()]
        image_input_name = next(
            (n for n in input_names if "image" in n.lower()), input_names[0] if input_names else None
        )
        mask_input_name = next(
            (n for n in input_names if "mask" in n.lower()), input_names[1] if len(input_names) > 1 else None
        )
        output_name = output_names[0] if output_names else None

        if not image_input_name or not mask_input_name or not output_name:
            self._load_error = "Cấu trúc input/output của file LaMa ONNX không hợp lệ."
            raise RuntimeError(self._load_error)

        self._session = session
        self._loaded_model_path = resolved_path
        self._provider = "cuda" if "CUDAExecutionProvider" in active_providers else "cpu"
        self._device_name = get_gpu_device_name() if self._provider == "cuda" else "CPU"
        self._image_input_name = image_input_name
        self._mask_input_name = mask_input_name
        self._output_name = output_name
        self._last_used = time.monotonic()
        self._load_error = None
        print(
            f"[LaMa GPU] Loaded {resolved_path} on {self._provider.upper()} "
            f"({self._device_name or 'unknown'}) — providers={active_providers}"
        )

    def inpaint_raw_512(
        self, rgb_bytes: bytes, mask_bytes: bytes, model_path: Optional[str] = None
    ) -> Tuple[bytes, str, Optional[str], float]:
        if len(rgb_bytes) != RGB_BYTE_LENGTH:
            raise ValueError(f"Expected {RGB_BYTE_LENGTH} RGB bytes, got {len(rgb_bytes)}")
        if len(mask_bytes) != MASK_BYTE_LENGTH:
            raise ValueError(f"Expected {MASK_BYTE_LENGTH} mask bytes, got {len(mask_bytes)}")

        target_model = model_path.strip() if model_path and model_path.strip() else LAMA_MODEL_PATH

        with self._lock:
            self._ensure_loaded_locked(target_model)

            rgb = np.frombuffer(rgb_bytes, dtype=np.uint8).reshape((LAMA_SIZE, LAMA_SIZE, 3))
            image_tensor = (rgb.astype(np.float32) / 255.0).transpose(2, 0, 1)[np.newaxis, ...]

            mask = np.frombuffer(mask_bytes, dtype=np.uint8).reshape((LAMA_SIZE, LAMA_SIZE))
            mask_tensor = (mask > 0).astype(np.float32)[np.newaxis, np.newaxis, ...]

            start = time.perf_counter()
            try:
                outputs = self._session.run(
                    [self._output_name],
                    {
                        self._image_input_name: image_tensor,
                        self._mask_input_name: mask_tensor,
                    },
                )
            except Exception as exc:
                self._load_error = f"CUDA inference thất bại: {exc}"
                self._release_locked()
                raise RuntimeError(self._load_error) from exc
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            self._last_used = time.monotonic()

            out = np.asarray(outputs[0], dtype=np.float32)
            if out.ndim == 4:
                out = out[0]
            # Auto-detect output scale ([0..1] vs [0..255])
            if float(np.max(out)) <= 1.5:
                out = out * 255.0
            out_hwc = np.clip(np.rint(out.transpose(1, 2, 0)), 0, 255).astype(np.uint8)
            out_bytes = np.ascontiguousarray(out_hwc).tobytes()

            return out_bytes, (self._provider or "cuda"), self._device_name, elapsed_ms

    def get_status(self) -> Dict[str, Any]:
        cuda_available = False
        try:
            preload_cuda_dlls()
            import onnxruntime as ort

            cuda_available = "CUDAExecutionProvider" in ort.get_available_providers()
        except Exception:
            pass

        model_path = self._loaded_model_path or LAMA_MODEL_PATH
        model_available = False
        try:
            p = Path(model_path)
            model_available = p.is_file() and p.stat().st_size > MIN_VALID_MODEL_BYTES
        except Exception:
            model_available = False

        return {
            "loaded": self._session is not None,
            "provider": self._provider,
            "device_name": self._device_name or get_gpu_device_name(),
            "model_path": model_path,
            "model_available": model_available,
            "idle_unload_seconds": LAMA_IDLE_UNLOAD_SECONDS,
            "last_error": self._load_error,
            "cuda_available": cuda_available,
        }


lama_engine = LamaEngine()
