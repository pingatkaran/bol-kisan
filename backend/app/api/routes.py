from collections import defaultdict, deque
from time import monotonic

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.core.config import Settings, get_settings
from app.schemas.comparison import (
    CompareRequest,
    CompareResponse,
    LiveCatalogResponse,
    OfficialMandiPriceResponse,
    TTSRequest,
    VoiceCatalogResponse,
)
from app.services.comparison import compare_live_mandis, compare_mandis, load_demo_data
from app.services.market_data import fetch_official_mandi_prices, get_live_catalog


router = APIRouter(prefix="/api")

_rate_limit_buckets: dict[str, deque[float]] = defaultdict(deque)


def clear_rate_limits() -> None:
    """Clear in-memory sliding-window rate limit buckets."""
    _rate_limit_buckets.clear()


def get_http_client(request: Request) -> httpx.AsyncClient | None:
    return getattr(request.app.state, "http_client", None)


def enforce_rate_limit(request: Request, settings: Settings = Depends(get_settings)) -> None:
    limit = settings.rate_limit_requests_per_minute
    if limit <= 0:
        return
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
    key = f"{request.url.path}:{client_ip}"
    now = monotonic()
    cutoff = now - 60.0
    bucket = _rate_limit_buckets[key]
    while bucket and bucket[0] < cutoff:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
    bucket.append(now)


@router.get("/demo-data")
def demo_data() -> dict:
    return load_demo_data()


@router.post("/compare", response_model=CompareResponse)
async def compare(
    request: CompareRequest,
    settings: Settings = Depends(get_settings),
    http_client: httpx.AsyncClient | None = Depends(get_http_client),
) -> CompareResponse:
    if request.data_mode == "live":
        return await compare_live_mandis(request, settings=settings, client=http_client)
    return compare_mandis(request)


@router.post("/tts")
async def synthesize_speech(
    request: TTSRequest,
    _: None = Depends(enforce_rate_limit),
    settings: Settings = Depends(get_settings),
    http_client: httpx.AsyncClient | None = Depends(get_http_client),
) -> Response:
    if not settings.cartesia_configured:
        raise HTTPException(status_code=503, detail="Enhanced speech is not configured")

    from app.services.tts import synthesize_with_cartesia

    audio = await synthesize_with_cartesia(request, settings, client=http_client)
    media_type = "audio/mpeg" if request.audio_format == "mp3" else "audio/wav"
    return Response(
        content=audio,
        media_type=media_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/voices", response_model=VoiceCatalogResponse)
async def indian_voices(
    settings: Settings = Depends(get_settings),
    http_client: httpx.AsyncClient | None = Depends(get_http_client),
) -> VoiceCatalogResponse:
    if not settings.cartesia_configured:
        raise HTTPException(status_code=503, detail="Enhanced speech is not configured")

    from app.services.tts import DEFAULT_VOICE_IDS, list_indian_voices

    voices = await list_indian_voices(settings, client=http_client)
    return VoiceCatalogResponse(
        voices=voices,
        count=len(voices),
        default_voice_ids=DEFAULT_VOICE_IDS,
    )


@router.get("/live-catalog", response_model=LiveCatalogResponse)
async def live_catalog(
    settings: Settings = Depends(get_settings),
    http_client: httpx.AsyncClient | None = Depends(get_http_client),
) -> LiveCatalogResponse:
    return await get_live_catalog(settings=settings, client=http_client)


@router.get("/market-prices", response_model=OfficialMandiPriceResponse)
async def official_market_prices(
    state: str = Query(default="", max_length=80),
    commodity: str = Query(min_length=2, max_length=80),
    market: list[str] = Query(default=[]),
    _: None = Depends(enforce_rate_limit),
    settings: Settings = Depends(get_settings),
    http_client: httpx.AsyncClient | None = Depends(get_http_client),
) -> OfficialMandiPriceResponse:
    return await fetch_official_mandi_prices(
        settings=settings,
        state=state,
        commodity=commodity,
        markets=market,
        client=http_client,
    )
