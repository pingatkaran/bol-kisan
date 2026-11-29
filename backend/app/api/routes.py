from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.core.config import Settings, get_settings
from app.schemas.comparison import (
    CompareRequest,
    CompareResponse,
    OfficialMandiPriceResponse,
    TTSRequest,
    VoiceCatalogResponse,
)
from app.services.comparison import compare_live_mandis, compare_mandis, load_demo_data
from app.services.market_data import fetch_official_mandi_prices


router = APIRouter(prefix="/api")


@router.get("/demo-data")
def demo_data() -> dict:
    return load_demo_data()


@router.post("/compare", response_model=CompareResponse)
async def compare(request: CompareRequest) -> CompareResponse:
    if request.data_mode == "live":
        return await compare_live_mandis(request)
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


@router.get("/market-prices", response_model=OfficialMandiPriceResponse)
async def official_market_prices(
    state: str = Query(min_length=2, max_length=80),
    commodity: str = Query(min_length=2, max_length=80),
    market: list[str] = Query(default=[]),
    settings: Settings = Depends(get_settings),
) -> OfficialMandiPriceResponse:
    return await fetch_official_mandi_prices(
        settings=settings,
        state=state,
        commodity=commodity,
        markets=market,
    )
