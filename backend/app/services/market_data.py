from datetime import date, datetime, timezone
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import Settings
from app.schemas.comparison import OfficialMandiPrice, OfficialMandiPriceResponse


DATA_GOV_BASE_URL = "https://api.data.gov.in/resource"


def _parse_date(value: str) -> date:
    for pattern in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, pattern).date()
        except ValueError:
            continue
    raise ValueError("Unsupported arrival date")


def normalize_records(records: list[dict[str, Any]]) -> list[OfficialMandiPrice]:
    normalized: list[OfficialMandiPrice] = []
    for record in records:
        try:
            minimum = int(float(record["min_price"]))
            maximum = int(float(record["max_price"]))
            modal = int(float(record["modal_price"]))
            if min(minimum, maximum, modal) <= 0:
                continue
            normalized.append(
                OfficialMandiPrice(
                    state=str(record["state"]).strip(),
                    district=str(record["district"]).strip(),
                    market=str(record["market"]).strip(),
                    commodity=str(record["commodity"]).strip(),
                    variety=str(record.get("variety", "")).strip(),
                    grade=str(record.get("grade", "")).strip(),
                    arrival_date=_parse_date(str(record["arrival_date"]).strip()),
                    min_price_per_quintal_inr=minimum,
                    max_price_per_quintal_inr=maximum,
                    modal_price_per_quintal_inr=modal,
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return sorted(normalized, key=lambda item: item.arrival_date, reverse=True)


async def fetch_official_mandi_prices(
    *,
    settings: Settings,
    state: str,
    commodity: str,
    markets: list[str],
    transport: httpx.AsyncBaseTransport | None = None,
) -> OfficialMandiPriceResponse:
    if not settings.official_mandi_data_configured:
        raise HTTPException(status_code=503, detail="Official mandi data is not configured")

    url = f"{DATA_GOV_BASE_URL}/{settings.data_gov_in_resource_id}"
    params: dict[str, str | int] = {
        "api-key": settings.data_gov_in_api_key,
        "format": "json",
        "limit": 1000,
        # data.gov.in exposes the State field as a keyword field; the
        # `.keyword` filter avoids a broad/empty query on this resource.
        "filters[state.keyword]": state,
        "filters[commodity]": commodity,
    }
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds, transport=transport) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(status_code=502, detail="Official mandi data source is unavailable") from error

    records = normalize_records(payload.get("records", []))
    requested = {_market_key(market) for market in markets}
    if requested:
        records = [record for record in records if _market_key(record.market) in requested]

    latest = max((record.arrival_date for record in records), default=None)
    stale = latest is None or (date.today() - latest).days > 2
    return OfficialMandiPriceResponse(
        data_status="official_daily",
        is_live=False,
        source_name="AGMARKNET via Open Government Data Platform India",
        source_resource_id=settings.data_gov_in_resource_id,
        source_url=url,
        price_basis="Daily wholesale min, modal, and max price per quintal",
        fetched_at=datetime.now(timezone.utc),
        latest_arrival_date=latest,
        stale=stale,
        records=records,
    )


def _market_key(value: str) -> str:
    """Match user-facing mandi names with AGMARKNET's APMC-prefixed names."""
    normalized = " ".join(value.casefold().replace("-", " ").split())
    for prefix in ("apmc ", "market committee ", "agricultural produce market committee "):
        if normalized.startswith(prefix):
            normalized = normalized[len(prefix):]
    return normalized.removesuffix(" market").strip()
