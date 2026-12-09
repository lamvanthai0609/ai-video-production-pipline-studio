from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ModelInfo(BaseModel):
    name: str
    description: str
    is_multi_speaker: bool
    is_multi_lingual: bool
    is_downloaded: bool


class SpeakersResponse(BaseModel):
    model: str
    total: int
    speakers: List[str]


class SynthesizeRequest(BaseModel):
    text: Optional[str] = Field(None, description="Chuỗi văn bản cần đọc")
    model: str = Field("vieneu/v3-turbo", description="Tên mô hình (ví dụ vieneu/v3-turbo hoặc tts_models/en/vctk/vits)")
    speaker: Optional[str] = Field("Ngọc Huyền", description="ID của giọng đọc (ví dụ Ngọc Huyền, Hải Đăng, Mai Anh...)")
    language: Optional[str] = Field(None, description="Mã ngôn ngữ (nếu có)")
    pause_duration: float = Field(0.25, description="Khoảng nghỉ giữa các câu tính bằng giây")
    enable_chunking: bool = Field(False, description="Tự động chia nhỏ kịch bản và render theo phân đoạn")
    chunk_size_words: int = Field(2500, description="Số từ mỗi phân đoạn (mặc định ~2500 từ tương đương ~10-12 phút)")
    output_format: str = Field("mp3", description="Định dạng xuất ưu tiên: mp3 hoặc wav")
    target_lufs: Optional[float] = Field(None, ge=-30.0, le=-5.0, description="Mức Loudness mục tiêu (LUFS, EBU R128). Để None để giữ âm lượng gốc theo model.")


class ChunkInfoItem(BaseModel):
    chunk_index: int
    sentences_count: int
    duration_seconds: Optional[float] = None
    status: str
    mp3_url: Optional[str] = None


class TaskStatusResponse(BaseModel):
    task_id: str
    status: str = Field(..., description="pending | processing | completed | failed | cancelled")
    progress: int = Field(0, description="Tiến độ xử lý từ 0 đến 100%")
    current_sentence: int = 0
    total_sentences: int = 0
    current_chunk: int = 1
    total_chunks: int = 1
    duration_seconds: Optional[float] = None
    mp3_url: Optional[str] = None
    wav_url: Optional[str] = None
    srt_url: Optional[str] = None
    chunks_info: Optional[List[Dict[str, Any]]] = None
    error: Optional[str] = None
