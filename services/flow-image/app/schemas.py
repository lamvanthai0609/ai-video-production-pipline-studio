from typing import Literal, Optional
from pydantic import BaseModel, Field


JobStatus = Literal["pending", "running", "done", "need_auth", "failed"]


class GenerateImageRequest(BaseModel):
    prompt: str = Field(..., min_length=1, description="Prompt mô tả ảnh cần tạo")
    outputPath: str = Field(..., min_length=1, description="Đường dẫn file ảnh đầu ra tuyệt đối")
    aspectRatio: Optional[Literal["16:9", "1:1", "9:16"]] = Field(
        default=None, description="Tỷ lệ khung hình mong muốn"
    )
    flowUrl: Optional[str] = Field(
        default=None, description="URL Google Flow hoặc project cụ thể"
    )
    flowProjectId: Optional[str] = Field(
        default=None, description="ID project Google Flow đã lưu để mở lại đúng project"
    )
    flowProjectUrl: Optional[str] = Field(
        default=None, description="URL đầy đủ của project Google Flow đã lưu"
    )
    modelName: Optional[str] = Field(
        default=None, description="Tên model trên giao diện Flow nếu cần chọn"
    )


class GenerateImageResponse(BaseModel):
    job_id: str
    status: JobStatus
    message: str


class JobStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    output_path: Optional[str] = None
    flow_project_id: Optional[str] = None
    flow_project_url: Optional[str] = None
    error: Optional[str] = None
    screenshot_path: Optional[str] = None
    created_at: str
    updated_at: str


class AuthOpenRequest(BaseModel):
    flowUrl: Optional[str] = Field(
        default=None, description="URL Google Flow để mở đăng nhập"
    )
