import concurrent.futures
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Callable, Dict, Optional

from app.flow_engine import LOGS_DIR, NeedAuthError, flow_engine


MAX_JOB_HISTORY = 100


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobManager:
    def __init__(self) -> None:
        self.jobs: Dict[str, dict] = {}
        self.lock = threading.Lock()
        self.busy = False
        # Hàng đợi tuần tự 1 job tại 1 thời điểm trên chrome_profile
        self.executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        self._stop_watchdog = threading.Event()
        self._shutting_down = threading.Event()
        self._watchdog_thread: Optional[threading.Thread] = None

    @property
    def is_shutting_down(self) -> bool:
        return self._shutting_down.is_set()

    def mark_shutting_down(self) -> None:
        self._shutting_down.set()
        self._stop_watchdog.set()

    def _prune_old_jobs_locked(self) -> None:
        if len(self.jobs) < MAX_JOB_HISTORY:
            return
        finished = {"done", "need_auth", "failed"}
        for jid in list(self.jobs.keys()):
            if len(self.jobs) < MAX_JOB_HISTORY:
                break
            if self.jobs[jid].get("status") in finished:
                del self.jobs[jid]

    def create_job(self) -> str:
        job_id = str(uuid.uuid4())
        now = _now_iso()
        with self.lock:
            self._prune_old_jobs_locked()
            self.jobs[job_id] = {
                "job_id": job_id,
                "status": "pending",
                "output_path": None,
                "flow_project_id": None,
                "flow_project_url": None,
                "error": None,
                "screenshot_path": None,
                "created_at": now,
                "updated_at": now,
            }
        return job_id

    def get_job(self, job_id: str) -> Optional[dict]:
        with self.lock:
            job = self.jobs.get(job_id)
            return dict(job) if job else None

    def update_job(self, job_id: str, **kwargs) -> None:
        with self.lock:
            if job_id in self.jobs:
                self.jobs[job_id].update(kwargs)
                self.jobs[job_id]["updated_at"] = _now_iso()

    def submit_generate(
        self,
        job_id: str,
        prompt: str,
        output_path: str,
        flow_url: Optional[str] = None,
        flow_project_id: Optional[str] = None,
        flow_project_url: Optional[str] = None,
        model_name: Optional[str] = None,
    ) -> None:
        def _run() -> None:
            if self._shutting_down.is_set():
                self.update_job(
                    job_id,
                    status="failed",
                    error="Flow Image Microservice đang tắt do trình duyệt Chrome đã đóng.",
                )
                return
            self.busy = True
            try:
                self.update_job(job_id, status="running")
                saved_path, resolved_pid, resolved_purl = flow_engine.generate_image(
                    job_id=job_id,
                    prompt=prompt,
                    output_path=output_path,
                    flow_url=flow_url,
                    flow_project_id=flow_project_id,
                    flow_project_url=flow_project_url,
                    model_name=model_name,
                )
                self.update_job(
                    job_id,
                    status="done",
                    output_path=saved_path,
                    flow_project_id=resolved_pid,
                    flow_project_url=resolved_purl,
                )
            except NeedAuthError as e:
                shot = LOGS_DIR / f"{job_id}.png"
                self.update_job(
                    job_id,
                    status="need_auth",
                    error=str(e),
                    flow_project_id=flow_engine.current_flow_project_id,
                    flow_project_url=flow_engine.current_flow_project_url,
                    screenshot_path=str(shot) if shot.exists() else None,
                )
            except Exception as e:
                shot = LOGS_DIR / f"{job_id}.png"
                self.update_job(
                    job_id,
                    status="failed",
                    error=str(e),
                    flow_project_id=flow_engine.current_flow_project_id,
                    flow_project_url=flow_engine.current_flow_project_url,
                    screenshot_path=str(shot) if shot.exists() else None,
                )
            finally:
                self.busy = False

        self.executor.submit(_run)

    def start_browser_and_watchdog(
        self,
        flow_url: str,
        on_browser_closed: Callable[[], None],
    ) -> None:
        """Mở Chrome ngay khi khởi động service và chạy watchdog theo dõi đóng Chrome."""
        flow_engine.set_on_browser_closed(on_browser_closed)
        self._stop_watchdog.clear()
        self.executor.submit(flow_engine.start_browser, flow_url)

        def _watchdog_loop() -> None:
            while not self._stop_watchdog.is_set():
                time.sleep(1.5)
                if self._stop_watchdog.is_set():
                    break
                if self.busy or not flow_engine.is_browser_open:
                    continue
                try:
                    fut = self.executor.submit(flow_engine.is_browser_alive)
                    alive = fut.result(timeout=5)
                except Exception:
                    continue
                if not alive and not self._stop_watchdog.is_set():
                    self._stop_watchdog.set()
                    on_browser_closed()
                    break

        self._watchdog_thread = threading.Thread(target=_watchdog_loop, daemon=True)
        self._watchdog_thread.start()

    def stop_watchdog(self) -> None:
        self._stop_watchdog.set()

    def focus_browser_sync(self, flow_url: Optional[str] = None) -> None:
        """Đưa cửa sổ Chrome hiện có lên trước (hoặc mở mới nếu chưa có) trên đúng thread executor."""
        fut = self.executor.submit(flow_engine.focus_or_open_browser, flow_url)
        fut.result(timeout=20)

    def close_worker_browser_sync(self) -> None:
        """Đóng trình duyệt của worker trên đúng thread executor."""
        fut = self.executor.submit(flow_engine.close_worker_browser, True)
        fut.result(timeout=15)


job_manager = JobManager()
