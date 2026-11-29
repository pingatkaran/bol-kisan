import asyncio
import logging
import re
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from time import monotonic
from typing import Any, AsyncIterator
from zoneinfo import ZoneInfo

import httpx
from fastapi import HTTPException

from app.core.config import Settings
from app.schemas.comparison import OfficialMandiPrice, OfficialMandiPriceResponse


logger = logging.getLogger(__name__)
DATA_GOV_BASE_URL = "https://api.data.gov.in/resource"
IST_ZONE = ZoneInfo("Asia/Kolkata")
MAX_PAGES = 5
PAGE_SIZE = 1000

MARKET_KEY_ALIASES = {
    "amarawati": "amravati",
    "amrawati": "amravati",
    "amrawati frui & veg": "amravati",
    "amrawati fruit & veg": "amravati",
    "amravati frui & veg": "amravati",
    "amravati fruit & veg": "amravati",
}

_market_cache: dict[tuple[str, str, str], tuple[float, list[OfficialMandiPrice]]] = {}
_market_cache_lock = asyncio.Lock()


def clear_market_cache() -> None:
    """Reset the in-memory official market price cache."""
    _market_cache.clear()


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


async def _fetch_all_pages(
    *,
    client: httpx.AsyncClient,
    url: str,
    settings: Settings,
    state: str,
    commodity: str,
) -> list[OfficialMandiPrice]:
    raw_records: list[dict[str, Any]] = []
    for page in range(MAX_PAGES):
        offset = page * PAGE_SIZE
        params: dict[str, str | int] = {
            "api-key": settings.data_gov_in_api_key,
            "format": "json",
            "limit": PAGE_SIZE,
            "offset": offset,
            # data.gov.in exposes the State field as a keyword field; the
            # `.keyword` filter avoids a broad/empty query on this resource.
            "filters[state.keyword]": state,
            "filters[commodity]": commodity,
        }
        response = await client.get(
            url,
            params=params,
            headers={
                "User-Agent": "bol-kisan/1.0",
                "Accept": "application/json",
            },
            timeout=settings.request_timeout_seconds,
        )
        response.raise_for_status()
        payload = response.json()
        batch = payload.get("records", [])
        if not isinstance(batch, list):
            break
        raw_records.extend(batch)
        total = payload.get("total")
        if len(batch) < PAGE_SIZE or (isinstance(total, int) and len(raw_records) >= total):
            break
    return normalize_records(raw_records)


def _classify_upstream_http_error(response: httpx.Response) -> tuple[str, str]:
    """Return a safe user detail and sanitized log metadata for upstream HTTP errors."""
    status = response.status_code
    content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower() or "unknown"
    server_tag = (response.headers.get("x-generator") or response.headers.get("server") or "").strip()[:40] or "unknown"
    reason = ""
    if content_type == "application/json":
        try:
            payload = response.json()
            if isinstance(payload, dict):
                raw_reason = payload.get("error") or payload.get("message") or ""
                if isinstance(raw_reason, str):
                    reason = " ".join(raw_reason.split())[:80]
        except ValueError:
            reason = ""

    log_meta = f"type={content_type} server={server_tag} reason={reason or 'none'}"
    if status == 403:
        normalized = reason.casefold()
        if any(token in normalized for token in ("key", "authoris", "authoriz", "token")):
            detail = "Official mandi data source rejected the configured API key (upstream HTTP 403)"
        elif content_type != "application/json" or "block" in normalized or not reason:
            detail = "Official mandi data source blocked requests from this server host (upstream HTTP 403)"
        else:
            detail = "Official mandi data source is unavailable (upstream HTTP 403)"
        return detail, log_meta
    return f"Official mandi data source is unavailable (upstream HTTP {status})", log_meta


async def fetch_official_mandi_prices(
    *,
    settings: Settings,
    state: str,
    commodity: str,
    markets: list[str],
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> OfficialMandiPriceResponse:
    if not settings.official_mandi_data_configured:
        raise HTTPException(status_code=503, detail="Official mandi data is not configured")

    url = f"{DATA_GOV_BASE_URL}/{settings.data_gov_in_resource_id}"
    cache_key = (settings.data_gov_in_resource_id, state.casefold(), commodity.casefold())
    use_cache = transport is None and settings.market_data_ttl_seconds > 0

    records: list[OfficialMandiPrice] | None = None
    if use_cache:
        now = monotonic()
        cached = _market_cache.get(cache_key)
        if cached and now < cached[0]:
            records = cached[1]

    if records is None:
        async with _market_cache_lock:
            now = monotonic()
            cached = _market_cache.get(cache_key) if use_cache else None
            if cached and now < cached[0]:
                records = cached[1]
            else:
                try:
                    async with _resolve_client(settings, client, transport) as active_client:
                        records = await _fetch_all_pages(
                            client=active_client,
                            url=url,
                            settings=settings,
                            state=state,
                            commodity=commodity,
                        )
                except httpx.TimeoutException as error:
                    logger.warning("Official mandi data request timed out (%s)", type(error).__name__)
                    raise HTTPException(
                        status_code=502,
                        detail="Official mandi data source timed out",
                    ) from error
                except httpx.HTTPStatusError as error:
                    status = error.response.status_code
                    detail, log_meta = _classify_upstream_http_error(error.response)
                    logger.warning("Official mandi data upstream HTTP %s (%s)", status, log_meta)
                    raise HTTPException(
                        status_code=502,
                        detail=detail,
                    ) from error
                except (httpx.HTTPError, ValueError) as error:
                    logger.warning("Official mandi data fetch error (%s)", type(error).__name__)
                    raise HTTPException(status_code=502, detail="Official mandi data source is unavailable") from error
                if use_cache:
                    _market_cache[cache_key] = (monotonic() + settings.market_data_ttl_seconds, records)

    requested = {market_key(market) for market in markets if market.strip()}
    filtered = [record for record in records if market_key(record.market) in requested] if requested else list(records)

    latest = max((record.arrival_date for record in filtered), default=None)
    today_ist = datetime.now(IST_ZONE).date()
    stale = latest is None or (today_ist - latest).days > 2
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
        records=filtered,
    )


def market_key(value: str) -> str:
    """Match user-facing mandi names with AGMARKNET's APMC-prefixed and variant spellings."""
    cleaned = re.sub(r"[-.,/()]+", " ", value.casefold())
    normalized = " ".join(cleaned.split())
    for prefix in ("agricultural produce market committee ", "apmc ", "market committee "):
        if normalized.startswith(prefix):
            normalized = normalized[len(prefix) :]
    canonical = normalized.removesuffix(" market").removesuffix(" apmc").strip()
    return MARKET_KEY_ALIASES.get(canonical, canonical)
