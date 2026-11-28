import httpx
from fastapi import HTTPException

from app.core.config import Settings
from app.schemas.comparison import TTSRequest


def build_cartesia_payload(request: TTSRequest, settings: Settings) -> dict:
    return {
        "model_id": settings.cartesia_model_id,
        "transcript": request.text,
        "voice": settings.cartesia_voice_id,
        "locale": request.language,
        "normalization": "auto",
        "output_format": {
            "container": "wav",
            "encoding": "pcm_s16le",
            "sample_rate": 44100,
        },
    }


async def synthesize_with_cartesia(request: TTSRequest, settings: Settings) -> bytes:
    payload = build_cartesia_payload(request, settings)
    headers = {
        "Authorization": f"Bearer {settings.cartesia_api_key}",
        "Cartesia-Version": settings.cartesia_api_version,
    }
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            response = await client.post("https://api.cartesia.ai/tts/bytes", json=payload, headers=headers)
            response.raise_for_status()
            return response.content
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Enhanced speech provider is unavailable") from exc
