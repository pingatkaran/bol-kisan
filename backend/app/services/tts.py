import asyncio
from collections import OrderedDict
from contextlib import asynccontextmanager
from time import monotonic
from typing import AsyncIterator

import httpx
from fastapi import HTTPException

from app.core.config import Settings
from app.schemas.comparison import IndianVoice, TTSRequest


# Warm, clear India-native voices suited to an advisory assistant. The selected
# locale gets its own default; users can override this from the full catalog.
DEFAULT_VOICE_IDS = {
    "en-IN": "c63361f8-d142-4c62-8da7-8f8149d973d6",  # Krishna — Friendly Pal
    "gu-IN": "5ef8514d-954b-4f57-a8c8-c211c0dba93a",  # Niyati — Thoughtful Coordinator
    "hi-IN": "6b02ffe5-e3cb-48c0-a023-c72f85953375",  # Sneha — Empathetic Voice
    "kn-IN": "4c00ff98-199c-4967-99ae-7b69125edcff",  # Disha — Friendly Anchor
    "ml-IN": "b426013c-002b-4e89-8874-8cd20b68373a",  # Latha — Friendly Host
    "mr-IN": "6885d235-07d5-4003-babe-b55e03eb88a3",  # Tanvi — Responsive Assistant
    "or-IN": "6726f351-819a-4a2d-9749-097a261d314a",  # Barsha — Prompt Liaison
    "pa-IN": "9bf2ddcd-bb35-4e90-81b3-21c8183b24f4",  # Navjot — Data Relayer
    "ta-IN": "d4470f50-295e-4e11-82a2-158d45bf6abc",  # Anitha — Warm Guide
    "te-IN": "76961778-5ce4-4aa9-9cdf-66a029d61a8f",  # Bhavani — Reassuring Companion
    "ur-IN": "01fc5e31-71e9-40dc-a220-06dbd4b4ed7e",  # Zara — Customer Guide
}

INDIAN_LANGUAGE_NAMES = {
    "as": "Assamese",
    "bn": "Bengali",
    "en": "Indian English",
    "gu": "Gujarati",
    "hi": "Hindi",
    "kn": "Kannada",
    "ml": "Malayalam",
    "mr": "Marathi",
    "or": "Odia",
    "pa": "Punjabi",
    "ta": "Tamil",
    "te": "Telugu",
    "ur": "Urdu",
}

MAX_AUDIO_CACHE_ENTRIES = 64

_voice_cache: list[IndianVoice] = []
_voice_cache_expires_at = 0.0
_voice_cache_key = ""
_voice_cache_lock = asyncio.Lock()

_audio_cache: OrderedDict[tuple[str, str, str, str, str], tuple[float, bytes]] = OrderedDict()
_audio_cache_lock = asyncio.Lock()


def clear_tts_caches() -> None:
    """Clear in-memory Cartesia voice catalog and audio synthesis caches."""
    global _voice_cache, _voice_cache_expires_at, _voice_cache_key
    _voice_cache = []
    _voice_cache_expires_at = 0.0
    _voice_cache_key = ""
    _audio_cache.clear()


def cartesia_headers(settings: Settings) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {settings.cartesia_api_key}",
        "Cartesia-Version": settings.cartesia_api_version,
    }


def resolve_voice_id(request: TTSRequest, settings: Settings) -> str:
    return request.voice_id or settings.cartesia_voice_id or DEFAULT_VOICE_IDS.get(
        request.language,
        DEFAULT_VOICE_IDS["en-IN"],
    )


def build_cartesia_payload(request: TTSRequest, settings: Settings) -> dict:
    output_format: dict[str, str | int]
    if request.audio_format == "mp3":
        output_format = {
            "container": "mp3",
            "sample_rate": 44100,
            "bit_rate": 64000,
        }
    else:
        output_format = {
            "container": "wav",
            "encoding": "pcm_s16le",
            "sample_rate": 44100,
        }
    return {
        "model_id": settings.cartesia_model_id,
        "transcript": request.text,
        "voice": resolve_voice_id(request, settings),
        "locale": request.language,
        "normalization": "auto",
        "output_format": output_format,
    }


@asynccontextmanager
async def _resolve_client(
    settings: Settings,
    client: httpx.AsyncClient | None,
    transport: httpx.AsyncBaseTransport | None,
) -> AsyncIterator[httpx.AsyncClient]:
    if client is not None and transport is None:
        yield client
        return
    async with httpx.AsyncClient(timeout=settings.request_timeout_seconds, transport=transport) as ephemeral:
        yield ephemeral


async def synthesize_with_cartesia(
    request: TTSRequest,
    settings: Settings,
    *,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> bytes:
    voice_id = resolve_voice_id(request, settings)
    cache_key = (
        settings.cartesia_model_id,
        voice_id,
        request.language,
        request.audio_format,
        request.text,
    )
    use_cache = transport is None and settings.tts_cache_ttl_seconds > 0

    if use_cache:
        async with _audio_cache_lock:
            cached = _audio_cache.get(cache_key)
            if cached and monotonic() < cached[0]:
                _audio_cache.move_to_end(cache_key)
                return cached[1]
            if cached:
                _audio_cache.pop(cache_key, None)

    payload = build_cartesia_payload(request, settings)
    try:
        async with _resolve_client(settings, client, transport) as active_client:
            response = await active_client.post(
                "https://api.cartesia.ai/tts/bytes",
                json=payload,
                headers=cartesia_headers(settings),
                timeout=settings.request_timeout_seconds,
            )
            response.raise_for_status()
            audio = response.content
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Enhanced speech provider is unavailable") from exc

    if not audio:
        raise HTTPException(status_code=502, detail="Enhanced speech provider returned empty audio")

    if use_cache:
        async with _audio_cache_lock:
            _audio_cache[cache_key] = (monotonic() + settings.tts_cache_ttl_seconds, audio)
            _audio_cache.move_to_end(cache_key)
            while len(_audio_cache) > MAX_AUDIO_CACHE_ENTRIES:
                _audio_cache.popitem(last=False)

    return audio


async def list_indian_voices(
    settings: Settings,
    *,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[IndianVoice]:
    """Return every current Cartesia voice whose country is India, cached for one hour."""
    global _voice_cache, _voice_cache_expires_at, _voice_cache_key
    expected_key = f"{settings.cartesia_api_key}:{settings.cartesia_api_version}"
    now = monotonic()
    if transport is None and _voice_cache and _voice_cache_key == expected_key and now < _voice_cache_expires_at:
        return _voice_cache

    async with _voice_cache_lock:
        now = monotonic()
        if transport is None and _voice_cache and _voice_cache_key == expected_key and now < _voice_cache_expires_at:
            return _voice_cache

        voices: list[IndianVoice] = []
        cursor: str | None = None
        try:
            async with _resolve_client(settings, client, transport) as active_client:
                for _ in range(20):
                    params: dict[str, str | int] = {"limit": 100}
                    if cursor:
                        params["starting_after"] = cursor
                    response = await active_client.get(
                        "https://api.cartesia.ai/voices",
                        params=params,
                        headers=cartesia_headers(settings),
                        timeout=settings.request_timeout_seconds,
                    )
                    response.raise_for_status()
                    body = response.json()
                    for item in body.get("data", []):
                        if item.get("country") != "IN":
                            continue
                        language = item.get("language") or "unknown"
                        voices.append(
                            IndianVoice(
                                id=item["id"],
                                name=item.get("name") or "Unnamed voice",
                                language=language,
                                language_name=INDIAN_LANGUAGE_NAMES.get(language, language.upper()),
                                gender=item.get("gender") or "unspecified",
                                tagline=item.get("tagline") or "",
                            )
                        )
                    if not body.get("has_more"):
                        break
                    cursor = body.get("next_page")
                    if not cursor:
                        break
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            if transport is None and _voice_cache and _voice_cache_key == expected_key:
                return _voice_cache
            raise HTTPException(status_code=502, detail="Voice catalog provider is unavailable") from exc

        voices.sort(key=lambda voice: (voice.language_name, voice.name))
        if transport is None:
            _voice_cache = voices
            _voice_cache_key = expected_key
            _voice_cache_expires_at = monotonic() + settings.voice_catalog_ttl_seconds
        return voices
