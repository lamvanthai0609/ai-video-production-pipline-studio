from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Request, Response

from app.modules.inpaint.engine import MASK_BYTE_LENGTH, RGB_BYTE_LENGTH, lama_engine

router = APIRouter(prefix="/inpaint", tags=["inpaint"])
EXPECTED_PAYLOAD_BYTES = RGB_BYTE_LENGTH + MASK_BYTE_LENGTH


@router.get("/status", summary="Trạng thái module LaMa Inpaint GPU")
def inpaint_status():
    return lama_engine.get_status()


@router.post("/unload", summary="Giải phóng model LaMa khỏi VRAM GPU ngay lập tức")
def inpaint_unload():
    unloaded = lama_engine.unload()
    return {"unloaded": unloaded, "loaded": False}


@router.post("/lama", summary="Inpaint 512x512 RGB + binary mask bằng LaMa ONNX CUDA")
async def inpaint_lama(
    request: Request,
    x_model_path: Optional[str] = Header(default=None),
):
    body = await request.body()
    if len(body) != EXPECTED_PAYLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Payload không hợp lệ: cần đúng {EXPECTED_PAYLOAD_BYTES} bytes, nhận {len(body)} bytes.",
        )

    rgb_bytes = body[:RGB_BYTE_LENGTH]
    mask_bytes = body[RGB_BYTE_LENGTH:]

    try:
        from starlette.concurrency import run_in_threadpool

        out_bytes, provider, device_name, elapsed_ms = await run_in_threadpool(
            lama_engine.inpaint_raw_512, rgb_bytes, mask_bytes, x_model_path
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return Response(
        content=out_bytes,
        media_type="application/octet-stream",
        headers={
            "X-Lama-Provider": provider,
            "X-Lama-Device": device_name or "",
            "X-Lama-Inference-Ms": f"{elapsed_ms:.1f}",
        },
    )
