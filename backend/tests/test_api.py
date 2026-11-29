import asyncio
from datetime import date

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import Settings
from app.schemas.comparison import TTSRequest
from app.services.tts import build_cartesia_payload
from app.services.market_data import fetch_official_mandi_prices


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
