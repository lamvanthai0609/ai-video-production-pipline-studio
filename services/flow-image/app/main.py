from contextlib import asynccontextmanager
import os
import sys
import threading
import time

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.flow_engine import CHROME_PROFILE_DIR, DEFAULT_FLOW_URL, STARTUP_FLOW_URL, flow_engine, logger
from app.job_manager import job_manager
from app.schemas import AuthOpenRequest, GenerateImageRequest, GenerateImageResponse, JobStatusResponse

_exit_lock = threading.Lock()
_exiting = False


def _trigger_process_exit(reason: str) -> None:
    global _exiting
    with _exit_lock:
        if _exiting:
            return
        _exiting = True

    logger.info("%s. Đang tắt Flow Image Microservice...", reason)
    job_manager.mark_shutting_down()

    def _shutdown_worker() -> None:
        # Chỉ đóng browser qua executor nếu Chrome vẫn đang mở (ví dụ /system/shutdown);
        # nếu người dùng vừa đóng Chrome thì không chờ phía sau các job đang xếp hàng để tránh mở lại Chrome.
        if flow_engine.is_browser_open:
            try:
                job_manager.close_worker_browser_sync()
            except Exception:
                pass
        for handler in list(logger.handlers):
            try:
                handler.flush()
            except Exception:
                pass
        try:
            sys.stdout.flush()
            sys.stderr.flush()
        except Exception:
            pass
        time.sleep(0.25)
        os._exit(0)

    threading.Thread(target=_shutdown_worker, daemon=True).start()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    job_manager.start_browser_and_watchdog(
        flow_url=STARTUP_FLOW_URL,
        on_browser_closed=lambda: _trigger_process_exit("Chrome đã đóng bởi người dùng"),
    )
    try:
        yield
    finally:
        job_manager.stop_watchdog()
        try:
            job_manager.close_worker_browser_sync()
        except Exception:
            pass


app = FastAPI(
    title="Google Flow Image Microservice",
    description="Dịch vụ tự động sinh ảnh qua Google Flow bằng Chrome persistent profile + CDP",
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


def _default_flow_port() -> int:
    try:
        import json
        from pathlib import Path
        ports_file = Path(__file__).resolve().parents[3] / "ports.json"
        if ports_file.exists():
            data = json.loads(ports_file.read_text(encoding="utf-8"))
            return int(data.get("flowImage", {}).get("profile1", 8201))
    except Exception:
        pass
    return 8201


@app.get("/health", summary="Kiểm tra trạng thái service và profile")
def health_check():
    port = int(os.environ.get("FLOW_PORT") or _default_flow_port())
    return {
        "status": "online",
        "service": "flow-image-service",
        "port": port,
        "profile_name": CHROME_PROFILE_DIR.name,
        "profile_dir": str(CHROME_PROFILE_DIR),
        "busy": job_manager.busy,
        "browser_open": flow_engine.is_browser_open,
        "current_flow_project_id": flow_engine.current_flow_project_id,
        "auth_window_open": flow_engine.is_auth_open,
        "profile_exists": flow_engine.has_profile_data(),
        "default_flow_url": DEFAULT_FLOW_URL,
    }


@app.post("/generate", response_model=GenerateImageResponse, summary="Xếp hàng tạo 1 ảnh qua Google Flow")
def generate_image(req: GenerateImageRequest):
    if job_manager.is_shutting_down:
        raise HTTPException(
            status_code=503,
            detail="Flow Image Microservice đang tắt.",
        )

    if flow_engine.is_auth_open:
        raise HTTPException(
            status_code=409,
            detail="Cửa sổ Chrome đăng nhập đang mở. Vui lòng đóng cửa sổ đăng nhập trước khi sinh ảnh.",
        )

    job_id = job_manager.create_job()
    job_manager.submit_generate(
        job_id=job_id,
        prompt=req.prompt.strip(),
        output_path=req.outputPath.strip(),
        flow_url=req.flowUrl,
        flow_project_id=req.flowProjectId,
        flow_project_url=req.flowProjectUrl,
        model_name=req.modelName,
    )
    return {
        "job_id": job_id,
        "status": "pending",
        "message": f"Đã xếp hàng job {job_id}. Kiểm tra tiến độ tại GET /jobs/{job_id}",
    }


@app.get("/jobs/{job_id}", response_model=JobStatusResponse, summary="Lấy trạng thái job sinh ảnh")
def get_job_status(job_id: str):
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy job_id")
    return job


@app.post("/auth/open", summary="Hiển thị cửa sổ Chrome với profile riêng để đăng nhập / xử lý CAPTCHA")
def open_auth(req: AuthOpenRequest = AuthOpenRequest()):
    if job_manager.busy:
        raise HTTPException(
            status_code=409,
            detail="Đang có job sinh ảnh đang chạy. Vui lòng đợi job hiện tại hoàn thành.",
        )

    job_manager.focus_browser_sync(flow_url=req.flowUrl)

    return {
        "success": True,
        "auth_window_open": False,
        "message": "Đã đưa cửa sổ Chrome Google Flow lên phía trước. Sau khi đăng nhập/xử lý CAPTCHA xong, giữ nguyên cửa sổ Chrome và bấm tạo ảnh tiếp.",
    }


@app.post("/auth/close", summary="Đóng trạng thái cửa sổ Chrome đăng nhập (giữ tương thích)")
def close_auth():
    flow_engine.close_auth_window()
    return {
        "success": True,
        "auth_window_open": False,
        "message": "Đã xác nhận đóng trạng thái đăng nhập.",
    }


@app.post("/system/shutdown", summary="Tắt microservice an toàn")
def shutdown_service():
    flow_engine.close_auth_window()
    _trigger_process_exit("Nhận yêu cầu tắt từ hệ thống")
    return {"status": "shutting_down", "message": "Flow Image Microservice đang tắt..."}
