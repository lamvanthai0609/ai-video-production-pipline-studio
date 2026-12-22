import os
import sys
import threading
import time
from contextlib import asynccontextmanager

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

from app.core.gpu import get_gpu_info, preload_cuda_dlls

# Preload CUDA 12 / cuDNN 9 DLLs from nvidia-*-cu12 packages before onnxruntime is imported
preload_cuda_dlls()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import IMAGE_PORT
from app.modules.inpaint.engine import lama_engine
from app.modules.inpaint.router import router as inpaint_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    lama_engine.start_idle_monitor()
    yield
    lama_engine.stop_idle_monitor()


app = FastAPI(
    title="Image & Video AI Microservice",
    description="Dịch vụ xử lý ảnh/video GPU theo từng module (LaMa Inpaint, mở rộng sau: upscale, video...)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", summary="Kiểm tra trạng thái service và GPU")
def health_check():
    return {
        "status": "online",
        "service": "image-service",
        "port": IMAGE_PORT,
        "modules": ["inpaint"],
        "gpu": get_gpu_info(),
        "inpaint": lama_engine.get_status(),
    }


@app.post("/system/shutdown", summary="Giải phóng VRAM và tắt service")
def system_shutdown():
    lama_engine.stop_idle_monitor()

    def _delayed_exit():
        time.sleep(0.3)
        os._exit(0)

    threading.Thread(target=_delayed_exit, daemon=True).start()
    return {"status": "shutting_down"}


app.include_router(inpaint_router)
