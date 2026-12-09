import concurrent.futures
import threading
import uuid
from typing import Any, Dict, List, Optional
from app.tts_engine import engine


MAX_TASK_HISTORY = 50


class TaskManager:
    def __init__(self):
        self.tasks: Dict[str, dict] = {}
        self.lock = threading.Lock()
        # Chạy 1 task TTS tại 1 thời điểm trên GPU để tránh out-of-memory (OOM)
        self.executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)

    def _prune_old_tasks_locked(self) -> None:
        if len(self.tasks) < MAX_TASK_HISTORY:
            return
        finished_statuses = {"completed", "failed", "cancelled"}
        for tid in list(self.tasks.keys()):
            if len(self.tasks) < MAX_TASK_HISTORY:
                break
            if self.tasks[tid].get("status") in finished_statuses:
                del self.tasks[tid]

    def create_task(self) -> str:
        task_id = str(uuid.uuid4())
        with self.lock:
            self._prune_old_tasks_locked()
            self.tasks[task_id] = {
                "task_id": task_id,
                "status": "pending",
                "progress": 0,
                "current_sentence": 0,
                "total_sentences": 0,
                "current_chunk": 1,
                "total_chunks": 1,
                "duration_seconds": None,
                "mp3_path": None,
                "wav_path": None,
                "srt_path": None,
                "chunks_info": [],
                "error": None,
            }
        return task_id

    def get_task(self, task_id: str) -> Optional[dict]:
        with self.lock:
            return self.tasks.get(task_id)

    def update_task(self, task_id: str, **kwargs):
        with self.lock:
            if task_id in self.tasks:
                self.tasks[task_id].update(kwargs)

    def cancel_task(self, task_id: str) -> bool:
        with self.lock:
            if task_id in self.tasks:
                if self.tasks[task_id]["status"] in ["pending", "processing"]:
                    self.tasks[task_id]["status"] = "cancelled"
                    self.tasks[task_id]["error"] = "Tác vụ đã bị hủy bởi người dùng"
                    return True
        return False

    def submit_synthesis(
        self,
        task_id: str,
        text: str,
        output_wav_path: str,
        output_srt_path: str,
        output_mp3_path: Optional[str] = None,
        model_name: str = "vieneu/v3-turbo",
        speaker: Optional[str] = None,
        language: Optional[str] = None,
        pause_duration: float = 0.25,
        enable_chunking: bool = False,
        chunk_size_words: int = 2500,
        target_lufs: Optional[float] = None,
    ):
        def _run():
            try:
                self.update_task(task_id, status="processing")

                def is_cancelled() -> bool:
                    with self.lock:
                        task = self.tasks.get(task_id)
                        return task is not None and task.get("status") == "cancelled"

                def progress_callback(cur_sentence: int, total_sentences: int, cur_chunk: int, total_chunks: int):
                    pct = int((cur_sentence / total_sentences) * 100) if total_sentences > 0 else 0
                    self.update_task(
                        task_id,
                        progress=min(99, pct),
                        current_sentence=cur_sentence,
                        total_sentences=total_sentences,
                        current_chunk=cur_chunk,
                        total_chunks=total_chunks,
                    )

                duration, chunks_info = engine.synthesize_to_files(
                    text=text,
                    output_wav_path=output_wav_path,
                    output_srt_path=output_srt_path,
                    output_mp3_path=output_mp3_path,
                    model_name=model_name,
                    speaker=speaker,
                    language=language,
                    pause_duration=pause_duration,
                    enable_chunking=enable_chunking,
                    chunk_size_words=chunk_size_words,
                    target_lufs=target_lufs,
                    task_id=task_id,
                    progress_callback=progress_callback,
                    is_cancelled=is_cancelled,
                )

                if is_cancelled():
                    return

                self.update_task(
                    task_id,
                    status="completed",
                    progress=100,
                    duration_seconds=round(duration, 2),
                    wav_path=output_wav_path,
                    mp3_path=output_mp3_path,
                    srt_path=output_srt_path,
                    chunks_info=chunks_info,
                )
            except InterruptedError:
                self.update_task(
                    task_id,
                    status="cancelled",
                    error="Tác vụ đã bị hủy bởi người dùng.",
                )
            except Exception as e:
                import traceback
                traceback.print_exc()
                self.update_task(
                    task_id,
                    status="failed",
                    error=str(e),
                )

        self.executor.submit(_run)


task_manager = TaskManager()
