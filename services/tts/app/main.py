import math
import os
import signal
import sys
from pathlib import Path
from typing import List, Optional

# Đảm bảo console Windows luôn dùng UTF-8 chuẩn xác
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.schemas import ModelInfo, SpeakersResponse, TaskStatusResponse
from app.task_manager import task_manager
from app.tts_engine import engine

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUTS_DIR = BASE_DIR / "data" / "outputs"
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="TTS Microservice (Coqui TTS & VieNeu-TTS v3 Turbo)",
    description="Dịch vụ chuyển văn bản thành giọng nói (Text-to-Speech) đa mô hình, tự động tạo subtitle SRT và chia nhỏ phân đoạn (Chunking)",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", summary="Kiểm tra trạng thái dịch vụ")
def health_check():
    return {
        "status": "online",
        "service": "tts-service",
        "device": engine.device,
        "gpu_available": engine.device == "cuda",
        "engine_version": "2.0.0",
    }


@app.get("/api/models", summary="Lấy danh sách các mô hình TTS hỗ trợ")
def get_models():
    models = engine.get_available_models()
    return {"models": models}


@app.get("/api/models/{model_name:path}/speakers", summary="Lấy danh sách giọng đọc theo mô hình")
def get_model_speakers(model_name: str, refresh: bool = False):
    try:
        speakers = engine.get_speakers(model_name, refresh=refresh)
        return {
            "model": model_name,
            "total": len(speakers),
            "speakers": speakers,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi nạp danh sách speakers: {str(e)}")


@app.post("/api/models/unload", summary="Giải phóng model đang giữ trên RAM/VRAM")
def unload_models():
    engine.unload_other_models(keep_model_name=None)
    return {"status": "ok", "message": "Đã giải phóng toàn bộ model khỏi RAM/VRAM."}


@app.post("/api/synthesize", summary="Gửi yêu cầu tổng hợp âm thanh & SRT (Hỗ trợ Text hoặc File .txt, Chunking)")
async def create_synthesis_task(
    text: Optional[str] = Form(None, description="Chuỗi văn bản cần đọc"),
    file: Optional[UploadFile] = File(None, description="File văn bản (.txt) nếu nội dung quá dài"),
    model: str = Form("vieneu/v3-turbo", description="Tên mô hình (mặc định: vieneu/v3-turbo)"),
    speaker: Optional[str] = Form("Ngọc Huyền", description="ID giọng đọc (ví dụ Ngọc Huyền, Hải Đăng, p225...)"),
    language: Optional[str] = Form(None, description="Ngôn ngữ (nếu dùng model đa ngôn ngữ)"),
    pause_duration: float = Form(0.25, description="Khoảng nghỉ giữa các câu tính bằng giây"),
    enable_chunking: bool = Form(False, description="Tự động chia nhỏ kịch bản và render theo phân đoạn"),
    chunk_size_words: int = Form(2500, description="Số từ mỗi phân đoạn (mặc định ~2500 từ tương đương ~10-12 phút)"),
    output_format: str = Form("mp3", description="Định dạng xuất âm thanh: mp3 hoặc wav"),
    target_lufs: Optional[float] = Form(None, description="Mức Loudness mục tiêu (LUFS, ví dụ -14). Để trống để giữ gốc theo model."),
):
    if target_lufs is not None and (not math.isfinite(target_lufs) or target_lufs < -30.0 or target_lufs > -5.0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Giá trị target_lufs phải nằm trong khoảng từ -30 đến -5 LUFS.",
        )

    final_text = ""
    # Ưu tiên đọc từ file nếu có file upload
    if file is not None:
        content = await file.read()
        try:
            final_text = content.decode("utf-8")
        except UnicodeDecodeError:
            final_text = content.decode("latin-1")
    elif text:
        final_text = text.strip()

    if not final_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng cung cấp chuỗi văn bản qua 'text' hoặc tải file lên qua 'file'.",
        )

    task_id = task_manager.create_task()
    output_wav_path = str(OUTPUTS_DIR / f"{task_id}.wav")
    output_mp3_path = str(OUTPUTS_DIR / f"{task_id}.mp3")
    output_srt_path = str(OUTPUTS_DIR / f"{task_id}.srt")

    task_manager.submit_synthesis(
        task_id=task_id,
        text=final_text,
        output_wav_path=output_wav_path,
        output_srt_path=output_srt_path,
        output_mp3_path=output_mp3_path,
        model_name=model,
        speaker=speaker,
        language=language,
        pause_duration=pause_duration,
        enable_chunking=enable_chunking,
        chunk_size_words=chunk_size_words,
        target_lufs=target_lufs,
    )

    return {
        "task_id": task_id,
        "status": "pending",
        "message": "Đã tiếp nhận tác vụ. Vui lòng kiểm tra tiến độ qua endpoint /api/tasks/{task_id}",
    }


@app.get("/api/tasks/{task_id}", response_model=TaskStatusResponse, summary="Kiểm tra tiến độ xử lý tác vụ")
def get_task_status(task_id: str):
    task = task_manager.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Không tìm thấy task_id")

    is_completed = task["status"] == "completed"
    wav_url = f"/api/download/{task_id}/wav" if is_completed else None
    mp3_url = f"/api/download/{task_id}/mp3" if is_completed else None
    srt_url = f"/api/download/{task_id}/srt" if is_completed else None

    # Bổ sung link tải cho các chunk nếu có
    raw_chunks = task.get("chunks_info", [])
    chunks_info = []
    for c in raw_chunks:
        chunks_info.append({
            **c,
            "mp3_url": f"/api/download/{task_id}/chunks/{c['chunk_index']}" if is_completed else None,
        })

    return {
        "task_id": task_id,
        "status": task["status"],
        "progress": task["progress"],
        "current_sentence": task["current_sentence"],
        "total_sentences": task["total_sentences"],
        "current_chunk": task.get("current_chunk", 1),
        "total_chunks": task.get("total_chunks", 1),
        "duration_seconds": task["duration_seconds"],
        "mp3_url": mp3_url,
        "wav_url": wav_url,
        "srt_url": srt_url,
        "chunks_info": chunks_info,
        "error": task["error"],
    }


@app.post("/api/tasks/{task_id}/cancel", summary="Hủy tác vụ TTS đang xử lý")
def cancel_task(task_id: str):
    success = task_manager.cancel_task(task_id)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy task_id hoặc tác vụ đã kết thúc")
    return {"task_id": task_id, "status": "cancelled", "message": "Đã hủy tác vụ thành công."}


@app.get("/api/download/{task_id}/mp3", summary="Tải file âm thanh nén nhẹ (.mp3)")
def download_mp3(task_id: str):
    task = task_manager.get_task(task_id)
    mp3_file = OUTPUTS_DIR / f"{task_id}.mp3"

    if not mp3_file.exists():
        # Fallback thử lấy wav nếu chưa có mp3
        wav_file = OUTPUTS_DIR / f"{task_id}.wav"
        if wav_file.exists():
            return FileResponse(
                path=str(wav_file),
                media_type="audio/wav",
                filename=f"speech_{task_id}.wav",
            )
        raise HTTPException(status_code=404, detail="File âm thanh MP3 chưa tồn tại hoặc chưa hoàn thành")

    return FileResponse(
        path=str(mp3_file),
        media_type="audio/mpeg",
        filename=f"speech_{task_id}.mp3",
    )


@app.get("/api/download/{task_id}/wav", summary="Tải file âm thanh (.wav)")
def download_wav(task_id: str):
    task = task_manager.get_task(task_id)
    wav_file = OUTPUTS_DIR / f"{task_id}.wav"

    if not wav_file.exists():
        # Fallback thử convert hoặc trả mp3 nếu không có wav
        mp3_file = OUTPUTS_DIR / f"{task_id}.mp3"
        if mp3_file.exists():
            return FileResponse(
                path=str(mp3_file),
                media_type="audio/mpeg",
                filename=f"speech_{task_id}.mp3",
            )
        raise HTTPException(status_code=404, detail="File âm thanh WAV không tồn tại hoặc chưa hoàn thành")

    return FileResponse(
        path=str(wav_file),
        media_type="audio/wav",
        filename=f"speech_{task_id}.wav",
    )


@app.get("/api/download/{task_id}/srt", summary="Tải file phụ đề (.srt)")
def download_srt(task_id: str):
    srt_file = OUTPUTS_DIR / f"{task_id}.srt"
    if not srt_file.exists():
        raise HTTPException(status_code=404, detail="File phụ đề không tồn tại hoặc chưa hoàn thành")

    return FileResponse(
        path=str(srt_file),
        media_type="text/plain; charset=utf-8",
        filename=f"speech_{task_id}.srt",
    )


@app.get("/api/download/{task_id}/chunks/{chunk_index}", summary="Tải file âm thanh của từng phân đoạn nhỏ (.mp3)")
def download_chunk_audio(task_id: str, chunk_index: int):
    chunks_dir = OUTPUTS_DIR / f"{task_id}_chunks"
    chunk_file = chunks_dir / f"chunk_{chunk_index}.mp3"

    if not chunk_file.exists():
        raise HTTPException(status_code=404, detail=f"Phân đoạn {chunk_index} không tồn tại")

    return FileResponse(
        path=str(chunk_file),
        media_type="audio/mpeg",
        filename=f"speech_{task_id}_part{chunk_index}.mp3",
    )


@app.post("/api/system/shutdown", summary="Tắt server giải phóng VRAM GPU (dành cho Node.js)")
def shutdown():
    """Cho phép Node.js gọi để tắt service giải phóng VRAM GPU khi người dùng tắt TTS."""
    def _kill():
        import time
        time.sleep(0.5)
        if sys.platform == "win32":
            os._exit(0)
        os.kill(os.getpid(), signal.SIGTERM)

    import threading
    threading.Thread(target=_kill, daemon=True).start()
    return {"status": "shutting_down", "message": "Server đang tắt để giải phóng tài nguyên GPU..."}
