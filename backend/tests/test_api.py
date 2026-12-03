import asyncio
import json
from datetime import date, timedelta
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from app.api.routes import clear_rate_limits
from app.core.config import Settings, get_settings
from app.main import app
from app.schemas.comparison import CompareRequest, TTSRequest
from app.services.comparison import compare_live_mandis
from app.services.market_data import clear_market_cache, fetch_official_mandi_prices, normalize_records
from app.services.snapshot_sync import sync_maharashtra_snapshot, sync_official_snapshot
from app.services.tts import build_cartesia_payload, clear_tts_caches, list_indian_voices, synthesize_with_cartesia


client = TestClient(app)


def valid_payload() -> dict:
    return {
        "crop_id": "onion",
        "quantity": 10,
        "quantity_unit": "quintal",
        "mandi_a_id": "akola",
        "mandi_b_id": "washim",
        "confirmed_by_user": True,
    }


def test_health_reports_demo_and_optional_tts_state() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["demo_data_available"] is True
    assert response.json()["optional_tts_configured"] is False
    assert response.json()["official_mandi_data_configured"] is False


def test_demo_data_endpoint_exposes_crops_and_mandis() -> None:
    response = client.get("/api/demo-data")
    assert response.status_code == 200
    body = response.json()
    assert body["dataset_status"] == "demo"
    assert len(body["crops"]) >= 3
    assert len(body["mandis"]) >= 3


def test_golden_onion_comparison() -> None:
    response = client.post("/api/compare", json=valid_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["data_status"] == "demo"
    assert body["is_live"] is False
    assert body["results"][0]["estimated_net_proceeds_inr"] == 11500
    assert body["results"][1]["estimated_net_proceeds_inr"] == 12500
    assert body["recommended_mandi_id"] == "washim"
    assert body["net_difference_inr"] == 1000


def test_kg_is_converted_to_quintals() -> None:
    payload = valid_payload()
    payload.update(quantity=1000, quantity_unit="kg")
    response = client.post("/api/compare", json=payload)
    assert response.status_code == 200
    assert response.json()["quantity"]["quintals"] == "10"


def test_quantity_above_max_quintals_is_rejected() -> None:
    payload = valid_payload()
    payload.update(quantity=1001, quantity_unit="quintal")
    assert client.post("/api/compare", json=payload).status_code == 422

    kg_payload = valid_payload()
    kg_payload.update(quantity=100001, quantity_unit="kg")
    assert client.post("/api/compare", json=kg_payload).status_code == 422


def test_confirmation_is_required() -> None:
    payload = valid_payload()
    payload["confirmed_by_user"] = False
    assert client.post("/api/compare", json=payload).status_code == 422


def test_duplicate_mandi_is_rejected() -> None:
    payload = valid_payload()
    payload["mandi_b_id"] = "akola"
    response = client.post("/api/compare", json=payload)
    assert response.status_code == 422


def test_invalid_quantity_is_rejected() -> None:
    payload = valid_payload()
    payload["quantity"] = 0
    assert client.post("/api/compare", json=payload).status_code == 422


def test_unknown_crop_is_safe() -> None:
    payload = valid_payload()
    payload["crop_id"] = "rice"
    response = client.post("/api/compare", json=payload)
    assert response.status_code == 404
    assert response.json()["detail"] == "Crop is not available in the demo dataset"


def test_unknown_mandi_is_rejected_safely() -> None:
    payload = valid_payload()
    payload["mandi_b_id"] = "nagpur"
    response = client.post("/api/compare", json=payload)
    assert response.status_code == 404
    assert response.json()["detail"] == "Mandi is not available in the demo dataset"


def test_higher_price_does_not_create_a_false_winner_when_net_is_tied() -> None:
    payload = valid_payload()
    payload["crop_id"] = "tomato"
    response = client.post("/api/compare", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["results"][1]["price_per_quintal_inr"] > body["results"][0]["price_per_quintal_inr"]
    assert body["results"][0]["estimated_net_proceeds_inr"] == body["results"][1]["estimated_net_proceeds_inr"]
    assert body["outcome"] == "tie"
    assert body["recommended_mandi_id"] is None


def test_unconfigured_tts_returns_controlled_error() -> None:
    response = client.post("/api/tts", json={"text": "Namaste", "language": "en-IN"})
    assert response.status_code == 503
    assert "configured" in response.json()["detail"]


def test_cartesia_payload_matches_current_bytes_contract() -> None:
    settings = Settings(cartesia_api_key="secret", cartesia_voice_id="voice-id")
    payload = build_cartesia_payload(TTSRequest(text="नमस्कार", language="mr-IN"), settings)
    assert payload["model_id"] == "sonic-3.6"
    assert payload["voice"] == "voice-id"
    assert payload["locale"] == "mr-IN"
    assert payload["output_format"]["container"] == "wav"


def test_cartesia_mp3_payload_uses_compressed_bitrate() -> None:
    settings = Settings(cartesia_api_key="secret")
    payload = build_cartesia_payload(TTSRequest(text="नमस्कार", language="mr-IN", audio_format="mp3"), settings)
    assert payload["output_format"] == {"container": "mp3", "sample_rate": 44100, "bit_rate": 64000}


def test_cartesia_uses_locale_default_without_configured_voice() -> None:
    settings = Settings(cartesia_api_key="secret")
    payload = build_cartesia_payload(TTSRequest(text="नमस्ते", language="hi-IN"), settings)
    assert payload["voice"] == "6b02ffe5-e3cb-48c0-a023-c72f85953375"


def test_request_voice_overrides_configured_default() -> None:
    selected = "4459a9a5-69d6-4680-b970-e13dc51845b6"
    settings = Settings(cartesia_api_key="secret", cartesia_voice_id="configured-voice")
    payload = build_cartesia_payload(TTSRequest(text="नमस्ते", language="hi-IN", voice_id=selected), settings)
    assert payload["voice"] == selected


def test_cartesia_accepts_an_expanded_indian_locale() -> None:
    settings = Settings(cartesia_api_key="secret")
    payload = build_cartesia_payload(TTSRequest(text="வணக்கம்", language="ta-IN"), settings)
    assert payload["locale"] == "ta-IN"
    assert payload["voice"] == "d4470f50-295e-4e11-82a2-158d45bf6abc"


def test_unconfigured_official_market_data_returns_controlled_error() -> None:
    response = client.get(
        "/api/market-prices",
        params={"state": "Maharashtra", "commodity": "Onion", "market": ["Akola", "Washim"]},
    )
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


def test_official_market_data_is_normalized_and_labelled_daily() -> None:
    today = date.today().strftime("%d/%m/%Y")

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["user-agent"] == "bol-kisan/1.0"
        assert request.url.params["filters[state.keyword]"] == "Maharashtra"
        assert request.url.params["filters[commodity]"] == "Onion"
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "APMC Akola ",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": today,
                        "min_price": "1200",
                        "max_price": "1500",
                        "modal_price": "1350",
                    },
                    {
                        "state": "Maharashtra",
                        "district": "Pune",
                        "market": "Pune",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": today,
                        "min_price": "0",
                        "max_price": "0",
                        "modal_price": "0",
                    },
                ]
            },
        )

    result = asyncio.run(
        fetch_official_mandi_prices(
            settings=Settings(data_gov_in_api_key="test-key"),
            state="Maharashtra",
            commodity="Onion",
            markets=["Akola"],
            transport=httpx.MockTransport(handler),
        )
    )
    assert result.data_status == "official_daily"
    assert result.is_live is False
    assert result.stale is False
    assert result.records[0].modal_price_per_quintal_inr == 1350
    assert result.records[0].market == "APMC Akola"


def test_compare_live_matches_agmarknet_amravati_variant_spellings() -> None:
    clear_market_cache()
    today_str = date.today().strftime("%d/%m/%Y")

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "APMC Akola ",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "Local",
                        "arrival_date": today_str,
                        "min_price": "1500",
                        "max_price": "3500",
                        "modal_price": "2800",
                    },
                    {
                        "state": "Maharashtra",
                        "district": "Amravati",
                        "market": "Amrawati(Frui & Veg. Market) ",
                        "commodity": "Onion",
                        "variety": "Red",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "2000",
                        "max_price": "3600",
                        "modal_price": "3100",
                    },
                ]
            },
        )

    request = CompareRequest(
        crop_id="onion",
        quantity=10,
        quantity_unit="quintal",
        mandi_a_id="akola",
        mandi_b_id="amravati",
        confirmed_by_user=True,
        data_mode="live",
    )
    result = asyncio.run(
        compare_live_mandis(
            request,
            settings=Settings(data_gov_in_api_key="test-key"),
            transport=httpx.MockTransport(handler),
        )
    )
    assert result.results[1].mandi_id == "amravati"
    assert result.results[1].price_per_quintal_inr == 3100
    assert result.recommended_mandi_id == "amravati"


def test_compare_live_selects_newest_arrival_not_oldest() -> None:
    today = date.today()
    older = (today - timedelta(days=2)).strftime("%d/%m/%Y")
    today_str = today.strftime("%d/%m/%Y")

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "Akola",
                        "commodity": "Onion",
                        "variety": "Red",
                        "grade": "FAQ",
                        "arrival_date": older,
                        "min_price": "800",
                        "max_price": "1000",
                        "modal_price": "900",
                    },
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "APMC Akola",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "1400",
                        "max_price": "1800",
                        "modal_price": "1600",
                    },
                    {
                        "state": "Maharashtra",
                        "district": "Washim",
                        "market": "Washim",
                        "commodity": "Onion",
                        "variety": "Local",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "1700",
                        "max_price": "2000",
                        "modal_price": "1850",
                    },
                ]
            },
        )

    request = CompareRequest(
        crop_id="onion",
        quantity=10,
        quantity_unit="quintal",
        mandi_a_id="akola",
        mandi_b_id="washim",
        confirmed_by_user=True,
        data_mode="live",
    )
    result = asyncio.run(
        compare_live_mandis(
            request,
            settings=Settings(data_gov_in_api_key="test-key"),
            transport=httpx.MockTransport(handler),
        )
    )
    assert result.data_status == "official_daily"
    assert result.results[0].price_per_quintal_inr == 1600
    assert result.results[0].variety == "Other"
    assert result.results[0].arrival_date == today
    assert result.results[1].price_per_quintal_inr == 1850
    assert result.recommended_mandi_id == "washim"


def test_compare_live_rejects_unknown_mandi_missing_market_and_stale_data() -> None:
    stale_day = (date.today() - timedelta(days=5)).strftime("%d/%m/%Y")

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "Akola",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": stale_day,
                        "min_price": "1000",
                        "max_price": "1200",
                        "modal_price": "1100",
                    },
                    {
                        "state": "Maharashtra",
                        "district": "Washim",
                        "market": "Washim",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": stale_day,
                        "min_price": "1100",
                        "max_price": "1300",
                        "modal_price": "1200",
                    },
                ]
            },
        )

    bad_mandi = CompareRequest(
        crop_id="onion",
        quantity=10,
        quantity_unit="quintal",
        mandi_a_id="akola",
        mandi_b_id="unknown-mandi",
        confirmed_by_user=True,
        data_mode="live",
    )
    try:
        asyncio.run(
            compare_live_mandis(
                bad_mandi,
                settings=Settings(data_gov_in_api_key="test-key"),
                transport=httpx.MockTransport(handler),
            )
        )
        assert False, "Expected HTTPException for unavailable All-India live mandi"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 424

    stale_request = CompareRequest(
        crop_id="onion",
        quantity=10,
        quantity_unit="quintal",
        mandi_a_id="akola",
        mandi_b_id="washim",
        confirmed_by_user=True,
        data_mode="live",
    )
    try:
        asyncio.run(
            compare_live_mandis(
                stale_request,
                settings=Settings(data_gov_in_api_key="test-key"),
                transport=httpx.MockTransport(handler),
            )
        )
        assert False, "Expected HTTPException for stale records"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 424

    missing_market = CompareRequest(
        crop_id="onion",
        quantity=10,
        quantity_unit="quintal",
        mandi_a_id="akola",
        mandi_b_id="amravati",
        confirmed_by_user=True,
        data_mode="live",
    )
    try:
        asyncio.run(
            compare_live_mandis(
                missing_market,
                settings=Settings(data_gov_in_api_key="test-key"),
                transport=httpx.MockTransport(handler),
            )
        )
        assert False, "Expected HTTPException for missing market"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 424


def test_official_market_data_caches_across_calls_and_paginates() -> None:
    clear_market_cache()
    today_str = date.today().strftime("%d/%m/%Y")
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        offset = int(request.url.params["offset"])
        if offset == 0:
            batch = [
                {
                    "state": "Maharashtra",
                    "district": "Pune",
                    "market": f"Pune {i}",
                    "commodity": "Onion",
                    "variety": "Other",
                    "grade": "FAQ",
                    "arrival_date": today_str,
                    "min_price": "1000",
                    "max_price": "1200",
                    "modal_price": "1100",
                }
                for i in range(1000)
            ]
            return httpx.Response(200, json={"total": 1001, "records": batch})
        return httpx.Response(
            200,
            json={
                "total": 1001,
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "Akola",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "1200",
                        "max_price": "1400",
                        "modal_price": "1300",
                    }
                ],
            },
        )

    settings = Settings(data_gov_in_api_key="test-key", market_data_ttl_seconds=60)

    async def run() -> tuple[int, int]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as pooled:
            first = await fetch_official_mandi_prices(
                settings=settings,
                state="Maharashtra",
                commodity="Onion",
                markets=["Akola"],
                client=pooled,
            )
            second = await fetch_official_mandi_prices(
                settings=settings,
                state="Maharashtra",
                commodity="Onion",
                markets=["Akola"],
                client=pooled,
            )
            return first.records[0].modal_price_per_quintal_inr, second.records[0].modal_price_per_quintal_inr

    first_price, second_price = asyncio.run(run())
    assert first_price == 1300
    assert second_price == 1300
    assert calls == 2
    clear_market_cache()


def test_cartesia_voices_and_tts_routes_with_caching_and_rate_limit() -> None:
    clear_tts_caches()
    clear_rate_limits()
    voice_calls = 0
    tts_calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal voice_calls, tts_calls
        if request.url.path == "/voices":
            voice_calls += 1
            if request.url.params.get("starting_after") == "p2":
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {"id": "v-in-2", "name": "Aarav", "country": "IN", "language": "en", "gender": "male"},
                        ],
                        "has_more": False,
                    },
                )
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"id": "v-us", "name": "Bob", "country": "US", "language": "en"},
                        {"id": "v-in-1", "name": "Sneha", "country": "IN", "language": "hi", "tagline": "Warm"},
                    ],
                    "has_more": True,
                    "next_page": "p2",
                },
            )
        tts_calls += 1
        return httpx.Response(200, content=b"ID3-MP3-AUDIO")

    settings = Settings(cartesia_api_key="test-key", rate_limit_requests_per_minute=2)

    async def verify_services() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as pooled:
            voices = await list_indian_voices(settings, client=pooled)
            cached_voices = await list_indian_voices(settings, client=pooled)
            assert [voice.id for voice in voices] == ["v-in-1", "v-in-2"]
            assert len(cached_voices) == 2
            assert voice_calls == 2

            req = TTSRequest(text="Namaste", language="hi-IN", audio_format="mp3")
            audio_a = await synthesize_with_cartesia(req, settings, client=pooled)
            audio_b = await synthesize_with_cartesia(req, settings, client=pooled)
            assert audio_a == b"ID3-MP3-AUDIO"
            assert audio_b == b"ID3-MP3-AUDIO"
            assert tts_calls == 1

    asyncio.run(verify_services())

    app.dependency_overrides[get_settings] = lambda: settings
    try:
        with TestClient(app) as route_client:
            voices_resp = route_client.get("/api/voices")
            assert voices_resp.status_code == 200
            assert voices_resp.json()["count"] == 2

            tts_resp_1 = route_client.post("/api/tts", json={"text": "Namaste", "language": "hi-IN", "audio_format": "mp3"})
            assert tts_resp_1.status_code == 200
            assert tts_resp_1.headers["content-type"].startswith("audio/mpeg")
            assert "max-age=3600" in tts_resp_1.headers["cache-control"]

            tts_resp_2 = route_client.post("/api/tts", json={"text": "Namaste", "language": "hi-IN", "audio_format": "mp3"})
            assert tts_resp_2.status_code == 200

            rate_limited = route_client.post("/api/tts", json={"text": "Namaste", "language": "hi-IN", "audio_format": "mp3"})
            assert rate_limited.status_code == 429
    finally:
        app.dependency_overrides.clear()
        clear_tts_caches()
        clear_rate_limits()


def test_small_kg_quantity_and_exact_max_boundary() -> None:
    small_payload = valid_payload()
    small_payload.update(quantity=0.5, quantity_unit="kg")
    small_resp = client.post("/api/compare", json=small_payload)
    assert small_resp.status_code == 200
    assert small_resp.json()["results"][0]["gross_proceeds_inr"] == 6
    assert small_resp.json()["results"][0]["estimated_net_proceeds_inr"] == -494

    max_payload = valid_payload()
    max_payload.update(quantity=1000, quantity_unit="quintal")
    assert client.post("/api/compare", json=max_payload).status_code == 200


def test_tts_and_market_error_edge_cases() -> None:
    assert client.post("/api/tts", json={"text": "", "language": "en-IN"}).status_code == 422
    assert client.post("/api/tts", json={"text": "a" * 801, "language": "en-IN"}).status_code == 422
    assert client.post("/api/tts", json={"text": "Hi", "language": "en-US"}).status_code == 422
    assert client.post("/api/tts", json={"text": "Hi", "language": "en-IN", "voice_id": "bad"}).status_code == 422

    clear_market_cache()
    clear_rate_limits()
    settings = Settings(data_gov_in_api_key="test-key", rate_limit_requests_per_minute=2)

    def timeout_handler(_: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    def forbidden_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, request=request, text="Forbidden")

    def invalid_json_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>WAF block</html>")

    async def verify_errors() -> None:
        try:
            await fetch_official_mandi_prices(
                settings=settings,
                state="Maharashtra",
                commodity="Onion",
                markets=["Akola"],
                transport=httpx.MockTransport(timeout_handler),
            )
            assert False, "Expected timeout 502"
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 502
            assert "timed out" in getattr(exc, "detail", "")

        try:
            await fetch_official_mandi_prices(
                settings=settings,
                state="Maharashtra",
                commodity="Onion",
                markets=["Akola"],
                transport=httpx.MockTransport(forbidden_handler),
            )
            assert False, "Expected 403 -> 502"
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 502
            assert "upstream HTTP 403" in getattr(exc, "detail", "")

        try:
            await fetch_official_mandi_prices(
                settings=settings,
                state="Maharashtra",
                commodity="Onion",
                markets=["Akola"],
                transport=httpx.MockTransport(invalid_json_handler),
            )
            assert False, "Expected ValueError -> 502"
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 502

    asyncio.run(verify_errors())

    from app.services.market_data import normalize_records

    normalized = normalize_records([
        {
            "state": "Maharashtra",
            "district": "Akola",
            "market": "APMC Akola",
            "commodity": "Onion",
            "arrival_date": "2026-11-28",
            "min_price": "1000",
            "max_price": "1400",
            "modal_price": "1200",
        },
        {
            "state": "Maharashtra",
            "district": "Akola",
            "market": "Bad Date",
            "commodity": "Onion",
            "arrival_date": "99-99-9999",
            "min_price": "1000",
            "max_price": "1400",
            "modal_price": "1200",
        },
    ])
    assert len(normalized) == 1
    assert str(normalized[0].arrival_date) == "2026-11-28"

    app.dependency_overrides[get_settings] = lambda: settings
    try:
        with TestClient(app) as route_client:
            route_client.app.state.http_client = httpx.AsyncClient(transport=httpx.MockTransport(forbidden_handler))
            assert route_client.get("/api/market-prices", params={"state": "Maharashtra", "commodity": "Onion"}).status_code == 502
            assert route_client.post(
                "/api/compare",
                json={**valid_payload(), "data_mode": "live"},
            ).status_code == 502
            assert route_client.get("/api/market-prices", params={"state": "Maharashtra", "commodity": "Onion"}).status_code == 502
            assert route_client.get("/api/market-prices", params={"state": "Maharashtra", "commodity": "Onion"}).status_code == 429
    finally:
        app.dependency_overrides.clear()
        clear_market_cache()
        clear_rate_limits()


def test_upstream_403_classification_and_key_whitespace_trimming() -> None:
    trimmed = Settings(data_gov_in_api_key="  sample-key \n")
    assert trimmed.data_gov_in_api_key == "sample-key"

    def json_key_error_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            403,
            request=request,
            headers={"X-Generator": "tyk.io"},
            json={"error": "Key not authorised"},
        )

    def html_waf_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            403,
            request=request,
            headers={"Content-Type": "text/html", "Server": "edge-waf"},
            text="<html>Access Denied</html>",
        )

    async def check_classifications() -> None:
        for handler, expected_phrase in (
            (json_key_error_handler, "rejected the configured API key"),
            (html_waf_handler, "blocked requests from this server host"),
        ):
            clear_market_cache()
            try:
                await fetch_official_mandi_prices(
                    settings=trimmed,
                    state="Maharashtra",
                    commodity="Onion",
                    markets=["Akola"],
                    transport=httpx.MockTransport(handler),
                )
                assert False, "Expected 403 -> 502"
            except Exception as exc:
                assert getattr(exc, "status_code", None) == 502
                detail = getattr(exc, "detail", "")
                assert "upstream HTTP 403" in detail
                assert expected_phrase in detail

    asyncio.run(check_classifications())


def test_snapshot_fallback_and_sync_merge(tmp_path: Path) -> None:
    clear_market_cache()
    today_str = date.today().strftime("%d/%m/%Y")
    yesterday_str = (date.today() - timedelta(days=1)).strftime("%d/%m/%Y")
    stale_str = (date.today() - timedelta(days=20)).strftime("%d/%m/%Y")
    snap_file = tmp_path / "official_snapshot.json"
    snap_file.write_text(
        json.dumps(
            {
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Akola",
                        "market": "APMC Akola",
                        "commodity": "Onion",
                        "variety": "Other",
                        "grade": "FAQ",
                        "arrival_date": stale_str,
                        "min_price": "900",
                        "max_price": "1100",
                        "modal_price": "1000",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    def sync_handler(request: httpx.Request) -> httpx.Response:
        if "35985678" in str(request.url):
            if request.url.params.get("filters[Arrival_Date]") == yesterday_str:
                return httpx.Response(
                    200,
                    json={
                        "records": [
                            {
                                "State": "Maharashtra",
                                "District": "Akola",
                                "Market": "APMC Akola ",
                                "Commodity": "Onion",
                                "Variety": "Other",
                                "Grade": "Local",
                                "Arrival_Date": yesterday_str,
                                "Min_Price": "2200",
                                "Max_Price": "3000",
                                "Modal_Price": "2800",
                            }
                        ]
                    },
                )
            return httpx.Response(200, json={"records": []})
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Maharashtra",
                        "district": "Amravati",
                        "market": "Amrawati(Frui & Veg. Market) ",
                        "commodity": "Onion",
                        "variety": "Red",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "2500",
                        "max_price": "3400",
                        "modal_price": "3100",
                    }
                ]
            },
        )

    sync_payload = asyncio.run(
        sync_maharashtra_snapshot(
            settings=Settings(data_gov_in_api_key="test-key"),
            output_path=snap_file,
            commodities=("Onion",),
            lookback_days=2,
            transport=httpx.MockTransport(sync_handler),
        )
    )
    assert sync_payload["record_count"] == 2  # pruned 20-day stale entry cleanly
    assert len(normalize_records(sync_payload["records"])) == 2

    def waf_403_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            403,
            request=request,
            headers={"Content-Type": "text/html"},
            text="<html>WAF block</html>",
        )

    snapshot_settings = Settings(
        data_gov_in_api_key="test-key",
        official_snapshot_path=str(snap_file),
    )
    assert snapshot_settings.official_snapshot_configured is True

    result = asyncio.run(
        compare_live_mandis(
            CompareRequest(
                crop_id="onion",
                quantity=10,
                quantity_unit="quintal",
                mandi_a_id="akola",
                mandi_b_id="amravati",
                confirmed_by_user=True,
                data_mode="live",
            ),
            settings=snapshot_settings,
            transport=httpx.MockTransport(waf_403_handler),
        )
    )
    assert result.data_status == "official_daily"
    assert result.recommended_mandi_id == "amravati"
    assert result.results[0].price_per_quintal_inr == 2800
    assert result.results[1].price_per_quintal_inr == 3100
    assert "snapshot" in (result.source_name or "")

    # Missing Washim includes available recent market suggestions in HTTP 424 detail.
    try:
        asyncio.run(
            compare_live_mandis(
                CompareRequest(
                    crop_id="onion",
                    quantity=10,
                    quantity_unit="quintal",
                    mandi_a_id="akola",
                    mandi_b_id="washim",
                    confirmed_by_user=True,
                    data_mode="live",
                ),
                settings=snapshot_settings,
                transport=httpx.MockTransport(waf_403_handler),
            )
        )
        assert False, "Expected 424 for Washim missing Onion"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 424
        assert "Recent prices are available for:" in getattr(exc, "detail", "")
        assert "Amravati" in getattr(exc, "detail", "")

    # Also verify HTTP snapshot URL path via MockTransport
    clear_market_cache()
    url_settings = Settings(official_snapshot_url="https://example.test/official_snapshot.json")

    def url_handler(request: httpx.Request) -> httpx.Response:
        if "example.test" in str(request.url):
            return httpx.Response(200, json=sync_payload)
        raise AssertionError("Should load directly from snapshot URL without upstream API key")

    from_url = asyncio.run(
        fetch_official_mandi_prices(
            settings=url_settings,
            state="Maharashtra",
            commodity="Onion",
            markets=["Akola", "Amravati"],
            transport=httpx.MockTransport(url_handler),
        )
    )
    assert len(from_url.records) == 2
    assert from_url.stale is False


def test_all_india_live_catalog_and_cross_state_comparison(tmp_path: Path) -> None:
    clear_market_cache()
    today_str = date.today().strftime("%d/%m/%Y")
    snap_file = tmp_path / "all_india.json"
    snap_file.write_text(
        json.dumps(
            {
                "synced_at": "2026-11-29T16:40:00+00:00",
                "records": [
                    {
                        "state": "Gujarat",
                        "district": "Rajkot",
                        "market": "Gondal APMC",
                        "commodity": "Wheat",
                        "variety": "Lokwan",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "2400",
                        "max_price": "2800",
                        "modal_price": "2650",
                    },
                    {
                        "state": "Madhya Pradesh",
                        "district": "Indore",
                        "market": "Indore APMC",
                        "commodity": "Wheat",
                        "variety": "Sharbati",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "2600",
                        "max_price": "3100",
                        "modal_price": "2900",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    all_india_settings = Settings(official_snapshot_path=str(snap_file))
    app.dependency_overrides[get_settings] = lambda: all_india_settings
    try:
        with TestClient(app) as all_india_client:
            catalog_res = all_india_client.get("/api/live-catalog")
            assert catalog_res.status_code == 200
            catalog = catalog_res.json()
            assert catalog["states"] == ["Gujarat", "Madhya Pradesh"]
            assert catalog["crops"] == ["Wheat"]
            assert len(catalog["markets"]) == 2

            compare_res = all_india_client.post(
                "/api/compare",
                json={
                    "crop_id": "Wheat",
                    "quantity": 10,
                    "quantity_unit": "quintal",
                    "mandi_a_id": "Gondal APMC",
                    "mandi_b_id": "Indore APMC",
                    "state_a": "Gujarat",
                    "state_b": "Madhya Pradesh",
                    "confirmed_by_user": True,
                    "data_mode": "live",
                },
            )
            assert compare_res.status_code == 200
            body = compare_res.json()
            assert body["crop"]["labels"] == {"en": "Wheat", "hi": "गेहूँ", "mr": "गहू", "gu": "ઘઉં"}
            assert body["results"][0]["mandi_name"] == "Gondal APMC (Gujarat)"
            assert body["results"][1]["mandi_name"] == "Indore APMC (Madhya Pradesh)"
            assert body["results"][0]["transport_cost_per_lot_inr"] == 0
            assert body["recommended_mandi_id"] == "Indore APMC"
            assert body["net_difference_inr"] == 2500

            duplicate_variant = all_india_client.post(
                "/api/compare",
                json={
                    "crop_id": "Wheat",
                    "quantity": 10,
                    "quantity_unit": "quintal",
                    "mandi_a_id": "Gondal",
                    "mandi_b_id": "Gondal APMC",
                    "state_a": "Gujarat",
                    "state_b": "Gujarat",
                    "confirmed_by_user": True,
                    "data_mode": "live",
                },
            )
            assert duplicate_variant.status_code == 422
    finally:
        app.dependency_overrides.clear()
        clear_market_cache()


def test_stale_snapshot_uses_short_cache_ttl_and_sync_compacts_older_duplicate_days(tmp_path: Path) -> None:
    clear_market_cache()
    today_date = date.today()
    yesterday_str = (today_date - timedelta(days=1)).strftime("%d/%m/%Y")
    today_str = today_date.strftime("%d/%m/%Y")
    stale_str = (today_date - timedelta(days=5)).isoformat()

    snap_file = tmp_path / "snap.json"
    snap_file.write_text(
        json.dumps(
            {
                "synced_at": "2026-11-29T10:00:00+00:00",
                "records": [
                    {
                        "state": "Gujarat",
                        "district": "Rajkot",
                        "market": "Gondal APMC",
                        "commodity": "Wheat",
                        "variety": "Lokwan",
                        "grade": "FAQ",
                        "arrival_date": stale_str,
                        "min_price_per_quintal_inr": 2500,
                        "max_price_per_quintal_inr": 2800,
                        "modal_price_per_quintal_inr": 2650,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    from app.services.market_data import _load_snapshot_bundle, _snapshot_cache

    settings = Settings(official_snapshot_path=str(snap_file), market_data_ttl_seconds=900)
    stale_records, _ = asyncio.run(_load_snapshot_bundle(settings=settings))
    assert len(stale_records) == 1
    expires_at = next(iter(_snapshot_cache.values()))[0]
    from time import monotonic
    assert expires_at - monotonic() <= 65.0

    # Compaction drops redundant older arrival when a newer day exists for same slot.
    def sync_handler(request: httpx.Request) -> httpx.Response:
        if "35985678" in str(request.url):
            if request.url.params.get("filters[Arrival_Date]") == yesterday_str:
                return httpx.Response(
                    200,
                    json={
                        "records": [
                            {
                                "State": "Gujarat",
                                "District": "Rajkot",
                                "Market": "Gondal APMC",
                                "Commodity": "Wheat",
                                "Variety": "Lokwan",
                                "Grade": "FAQ",
                                "Arrival_Date": yesterday_str,
                                "Min_Price": "2500",
                                "Max_Price": "2750",
                                "Modal_Price": "2625",
                            }
                        ]
                    },
                )
            return httpx.Response(200, json={"records": []})
        return httpx.Response(
            200,
            json={
                "records": [
                    {
                        "state": "Gujarat",
                        "district": "Rajkot",
                        "market": "Gondal APMC",
                        "commodity": "Wheat",
                        "variety": "Lokwan",
                        "grade": "FAQ",
                        "arrival_date": today_str,
                        "min_price": "2600",
                        "max_price": "2900",
                        "modal_price": "2750",
                    }
                ]
            },
        )

    compacted = asyncio.run(
        sync_official_snapshot(
            settings=Settings(data_gov_in_api_key="test-key"),
            output_path=snap_file,
            lookback_days=2,
            window_days=2,
            transport=httpx.MockTransport(sync_handler),
        )
    )
    assert compacted["record_count"] == 1
    assert compacted["records"][0]["modal_price_per_quintal_inr"] == 2750
    clear_market_cache()
