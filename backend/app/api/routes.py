from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.config import Settings, get_settings
from app.schemas.comparison import CompareRequest, CompareResponse, TTSRequest
from app.services.comparison import compare_mandis, load_demo_data


router = APIRouter(prefix="/api")


@router.get("/demo-data")
def demo_data() -> dict:
    return load_demo_data()


@router.post("/compare", response_model=CompareResponse)
def compare(request: CompareRequest) -> CompareResponse:
    return compare_mandis(request)


@router.post("/tts")
async def synthesize_speech(
    request: TTSRequest,
    settings: Settings = Depends(get_settings),
) -> Response:
    if not settings.cartesia_configured:
        raise HTTPException(status_code=503, detail="Enhanced speech is not configured")

    from app.services.tts import synthesize_with_cartesia

    audio = await synthesize_with_cartesia(request, settings)
    return Response(content=audio, media_type="audio/wav")
