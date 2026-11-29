from time import monotonic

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

_voice_cache: list[IndianVoice] = []
_voice_cache_expires_at = 0.0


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
    return {
        "model_id": settings.cartesia_model_id,
        "transcript": request.text,
        "voice": resolve_voice_id(request, settings),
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
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            response = await client.post(
                "https://api.cartesia.ai/tts/bytes",
                json=payload,
                headers=cartesia_headers(settings),
            )
            response.raise_for_status()
            return response.content
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Enhanced speech provider is unavailable") from exc


async def list_indian_voices(settings: Settings) -> list[IndianVoice]:
    """Return every current Cartesia voice whose country is India, cached for one hour."""
    global _voice_cache, _voice_cache_expires_at
    now = monotonic()
    if _voice_cache and now < _voice_cache_expires_at:
        return _voice_cache

    voices: list[IndianVoice] = []
    cursor: str | None = None
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            for _ in range(20):
                params: dict[str, str | int] = {"limit": 100}
                if cursor:
                    params["starting_after"] = cursor
                response = await client.get(
                    "https://api.cartesia.ai/voices",
                    params=params,
                    headers=cartesia_headers(settings),
                )
                response.raise_for_status()
                body = response.json()
                for item in body.get("data", []):
                    if item.get("country") != "IN":
                        continue
                    language = item.get("language") or "unknown"
                    voices.append(IndianVoice(
                        id=item["id"],
                        name=item.get("name") or "Unnamed voice",
                        language=language,
                        language_name=INDIAN_LANGUAGE_NAMES.get(language, language.upper()),
                        gender=item.get("gender") or "unspecified",
                        tagline=item.get("tagline") or "",
                    ))
                if not body.get("has_more"):
                    break
                cursor = body.get("next_page")
                if not cursor:
                    break
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        if _voice_cache:
            return _voice_cache
        raise HTTPException(status_code=502, detail="Voice catalog provider is unavailable") from exc

    voices.sort(key=lambda voice: (voice.language_name, voice.name))
    _voice_cache = voices
    _voice_cache_expires_at = now + settings.voice_catalog_ttl_seconds
    return voices
