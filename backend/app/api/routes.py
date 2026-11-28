from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.config import Settings, get_settings
from app.schemas.comparison import CompareRequest, CompareResponse, TTSRequest, VoiceCatalogResponse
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


@router.get("/voices", response_model=VoiceCatalogResponse)
async def indian_voices(settings: Settings = Depends(get_settings)) -> VoiceCatalogResponse:
    if not settings.cartesia_configured:
        raise HTTPException(status_code=503, detail="Enhanced speech is not configured")

    from app.services.tts import DEFAULT_VOICE_IDS, list_indian_voices

    voices = await list_indian_voices(settings)
    return VoiceCatalogResponse(
        voices=voices,
        count=len(voices),
        default_voice_ids=DEFAULT_VOICE_IDS,
    )
