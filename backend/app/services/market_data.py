import asyncio
import json
import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from time import monotonic
from typing import Any, AsyncIterator
from zoneinfo import ZoneInfo

import httpx
from fastapi import HTTPException

from app.core.config import Settings
from app.schemas.comparison import (
    LiveCatalogResponse,
    LiveMarketSummary,
    OfficialMandiPrice,
    OfficialMandiPriceResponse,
)


logger = logging.getLogger(__name__)
DATA_GOV_BASE_URL = "https://api.data.gov.in/resource"
METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
IST_ZONE = ZoneInfo("Asia/Kolkata")
MAX_PAGES = 5
PAGE_SIZE = 1000
FRESHNESS_MAX_DAYS = 2

MARKET_KEY_ALIASES = {
    "amarawati": "amravati",
    "amrawati": "amravati",
    "amrawati frui & veg": "amravati",
    "amrawati fruit & veg": "amravati",
    "amravati frui & veg": "amravati",
    "amravati fruit & veg": "amravati",
}

_market_cache: dict[tuple[str, str, str], tuple[float, list[OfficialMandiPrice], bool]] = {}
_market_cache_lock = asyncio.Lock()
_snapshot_cache: dict[tuple[str, str], tuple[float, list[OfficialMandiPrice], str | None]] = {}
_snapshot_cache_lock = asyncio.Lock()
_waf_blocked_until: float = 0.0
_gcp_token_cache: tuple[float, str] | None = None


def clear_market_cache() -> None:
    """Reset in-memory market, snapshot, WAF cooldown, and token caches."""
    global _waf_blocked_until, _gcp_token_cache
    _market_cache.clear()
    _snapshot_cache.clear()
    _waf_blocked_until = 0.0
    _gcp_token_cache = None


def _parse_date(value: str) -> date:
    for pattern in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, pattern).date()
        except ValueError:
            continue
    raise ValueError("Unsupported arrival date")


def _record_field(record: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        if key in record and record[key] not in (None, ""):
            return record[key]
    raise KeyError(keys[0])


def normalize_records(records: list[dict[str, Any]]) -> list[OfficialMandiPrice]:
    normalized: list[OfficialMandiPrice] = []
    for record in records:
        try:
            if "modal_price_per_quintal_inr" in record:
                normalized.append(OfficialMandiPrice.model_validate(record))
                continue
            minimum = int(float(_record_field(record, "min_price", "Min_Price")))
            maximum = int(float(_record_field(record, "max_price", "Max_Price")))
            modal = int(float(_record_field(record, "modal_price", "Modal_Price")))
            if min(minimum, maximum, modal) <= 0:
                continue
            normalized.append(
                OfficialMandiPrice(
                    state=str(_record_field(record, "state", "State")).strip(),
                    district=str(_record_field(record, "district", "District")).strip(),
                    market=str(_record_field(record, "market", "Market")).strip(),
                    commodity=str(_record_field(record, "commodity", "Commodity")).strip(),
                    variety=str(record.get("variety") or record.get("Variety") or "").strip(),
                    grade=str(record.get("grade") or record.get("Grade") or "").strip(),
                    arrival_date=_parse_date(str(_record_field(record, "arrival_date", "Arrival_Date")).strip()),
                    min_price_per_quintal_inr=minimum,
                    max_price_per_quintal_inr=maximum,
                    modal_price_per_quintal_inr=modal,
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return sorted(normalized, key=lambda item: item.arrival_date, reverse=True)


def merge_official_records(
    primary: list[OfficialMandiPrice],
    secondary: list[OfficialMandiPrice],
    *,
    cutoff_days: int | None = None,
    reference_date: date | None = None,
) -> list[OfficialMandiPrice]:
    """Deduplicate official records keeping primary items first, optionally pruned to cutoff_days."""
    min_date: date | None = None
    if cutoff_days is not None:
        base_day = reference_date or datetime.now(IST_ZONE).date()
        min_date = base_day - timedelta(days=cutoff_days)

    deduped: dict[tuple[str, str, str, date, str], OfficialMandiPrice] = {}
    for item in (*primary, *secondary):
        if min_date is not None and item.arrival_date < min_date:
            continue
        identity = (
            item.state.casefold(),
            item.commodity.casefold(),
            market_key(item.market),
            item.arrival_date,
            item.variety.casefold(),
        )
        deduped.setdefault(identity, item)
    return sorted(deduped.values(), key=lambda item: item.arrival_date, reverse=True)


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
        }
        if state.strip():
            # data.gov.in exposes the State field as a keyword field; the
            # `.keyword` filter avoids a broad/empty query on this resource.
            params["filters[state.keyword]"] = state.strip()
        if commodity.strip():
            params["filters[commodity]"] = commodity.strip()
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


async def _get_gcp_access_token(client: httpx.AsyncClient) -> str | None:
    """Fetch a short-lived GCP access token from Cloud Run metadata when reading private GCS URLs."""
    global _gcp_token_cache
    now = monotonic()
    if _gcp_token_cache and now < _gcp_token_cache[0]:
        return _gcp_token_cache[1]
    try:
        response = await client.get(
            METADATA_TOKEN_URL,
            headers={"Metadata-Flavor": "Google"},
            timeout=1.5,
        )
        response.raise_for_status()
        payload = response.json()
        token = payload.get("access_token")
        expires_in = int(payload.get("expires_in", 300))
        if isinstance(token, str) and token:
            _gcp_token_cache = (now + max(30, expires_in - 60), token)
            return token
    except (httpx.HTTPError, ValueError, TypeError):
        return None
    return None


async def _load_snapshot_bundle(
    *,
    settings: Settings,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[list[OfficialMandiPrice], str | None]:
    """Load and cache the full synced official AGMARKNET snapshot plus its synced_at timestamp."""
    snapshot_url = settings.official_snapshot_url.strip()
    snapshot_path = settings.official_snapshot_path.strip()
    if not snapshot_url and not snapshot_path:
        return [], None

    cache_key = (snapshot_url, snapshot_path)
    use_cache = transport is None and settings.market_data_ttl_seconds > 0
    if use_cache:
        now = monotonic()
        cached = _snapshot_cache.get(cache_key)
        if cached and now < cached[0]:
            return cached[1], cached[2]

    async with _snapshot_cache_lock:
        now = monotonic()
        cached = _snapshot_cache.get(cache_key) if use_cache else None
        if cached and now < cached[0]:
            return cached[1], cached[2]

        raw_records: list[dict[str, Any]] = []
        synced_at: str | None = None
        if snapshot_url:
            try:
                async with _resolve_client(settings, client, transport) as active_client:
                    headers = {"Accept": "application/json"}
                    if snapshot_url.startswith("https://storage.googleapis.com/") and os.environ.get("K_SERVICE"):
                        token = await _get_gcp_access_token(active_client)
                        if token:
                            headers["Authorization"] = f"Bearer {token}"
                    response = await active_client.get(
                        snapshot_url,
                        headers=headers,
                        timeout=settings.request_timeout_seconds,
                    )
                    response.raise_for_status()
                    payload = response.json()
                    if isinstance(payload, dict) and isinstance(payload.get("records"), list):
                        raw_records = payload["records"]
                        raw_synced = payload.get("synced_at")
                        synced_at = raw_synced if isinstance(raw_synced, str) else None
            except (httpx.HTTPError, ValueError) as error:
                logger.warning("Official snapshot URL load failed (%s)", type(error).__name__)

        if not raw_records and snapshot_path:
            path = Path(snapshot_path)
            if path.is_file():
                try:
                    payload = json.loads(path.read_text(encoding="utf-8"))
                    if isinstance(payload, dict) and isinstance(payload.get("records"), list):
                        raw_records = payload["records"]
                        raw_synced = payload.get("synced_at")
                        synced_at = raw_synced if isinstance(raw_synced, str) else None
                except (OSError, ValueError) as error:
                    logger.warning("Official snapshot file load failed (%s)", type(error).__name__)

        all_records = normalize_records(raw_records)
        if use_cache and all_records:
            _snapshot_cache[cache_key] = (monotonic() + settings.market_data_ttl_seconds, all_records, synced_at)
        return all_records, synced_at


async def load_snapshot_records(
    *,
    settings: Settings,
    state: str,
    commodity: str,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[OfficialMandiPrice]:
    """Load synced AGMARKNET records filtered optionally by state and/or commodity."""
    all_records, _ = await _load_snapshot_bundle(settings=settings, client=client, transport=transport)
    state_key = state.casefold().strip()
    commodity_key = commodity.casefold().strip()
    return [
        item
        for item in all_records
        if (not state_key or item.state.casefold() == state_key)
        and (not commodity_key or item.commodity.casefold() == commodity_key)
    ]


async def fetch_official_mandi_prices(
    *,
    settings: Settings,
    state: str,
    commodity: str,
    markets: list[str],
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> OfficialMandiPriceResponse:
    global _waf_blocked_until
    if not settings.official_mandi_data_configured:
        raise HTTPException(status_code=503, detail="Official mandi data is not configured")

    url = f"{DATA_GOV_BASE_URL}/{settings.data_gov_in_resource_id}"
    cache_key = (settings.data_gov_in_resource_id, state.casefold(), commodity.casefold())
    use_cache = transport is None and settings.market_data_ttl_seconds > 0

    records: list[OfficialMandiPrice] | None = None
    served_from_snapshot = False
    if use_cache:
        now = monotonic()
        cached = _market_cache.get(cache_key)
        if cached and now < cached[0]:
            records = cached[1]
            served_from_snapshot = cached[2]

    if records is None:
        async with _market_cache_lock:
            now = monotonic()
            cached = _market_cache.get(cache_key) if use_cache else None
            if cached and now < cached[0]:
                records = cached[1]
                served_from_snapshot = cached[2]
            else:
                direct_allowed = bool(settings.data_gov_in_api_key) and (
                    transport is not None or not settings.official_snapshot_configured or now >= _waf_blocked_until
                )
                upstream_error: HTTPException | None = (
                    None
                    if direct_allowed or not settings.data_gov_in_api_key
                    else HTTPException(
                        status_code=502,
                        detail="Official mandi data source blocked requests from this server host (upstream HTTP 403)",
                    )
                )
                if direct_allowed:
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
                        upstream_error = HTTPException(status_code=502, detail="Official mandi data source timed out")
                    except httpx.HTTPStatusError as error:
                        status = error.response.status_code
                        detail, log_meta = _classify_upstream_http_error(error.response)
                        logger.warning("Official mandi data upstream HTTP %s (%s)", status, log_meta)
                        if (
                            status == 403
                            and "blocked requests" in detail
                            and transport is None
                            and settings.official_snapshot_configured
                        ):
                            _waf_blocked_until = monotonic() + max(60, settings.market_data_ttl_seconds)
                        upstream_error = HTTPException(status_code=502, detail=detail)
                    except (httpx.HTTPError, ValueError) as error:
                        logger.warning("Official mandi data fetch error (%s)", type(error).__name__)
                        upstream_error = HTTPException(status_code=502, detail="Official mandi data source is unavailable")

                if records is not None:
                    if settings.official_snapshot_configured and transport is None:
                        snapshot_records = await load_snapshot_records(
                            settings=settings,
                            state=state,
                            commodity=commodity,
                            client=client,
                            transport=None,
                        )
                        if snapshot_records:
                            today_ist = datetime.now(IST_ZONE).date()
                            records = merge_official_records(
                                records,
                                snapshot_records,
                                cutoff_days=FRESHNESS_MAX_DAYS,
                                reference_date=today_ist,
                            )
                elif settings.official_snapshot_configured:
                    records = await load_snapshot_records(
                        settings=settings,
                        state=state,
                        commodity=commodity,
                        client=client,
                        transport=transport,
                    )
                    if records:
                        served_from_snapshot = True
                    elif upstream_error is not None:
                        raise upstream_error
                    else:
                        raise HTTPException(status_code=502, detail="Official mandi data snapshot is unavailable")
                elif upstream_error is not None:
                    raise upstream_error
                else:
                    raise HTTPException(status_code=503, detail="Official mandi data is not configured")

                if use_cache:
                    _market_cache[cache_key] = (
                        monotonic() + settings.market_data_ttl_seconds,
                        records,
                        served_from_snapshot,
                    )

    today_ist = datetime.now(IST_ZONE).date()
    available_markets = sorted(
        {
            record.market
            for record in records
            if (today_ist - record.arrival_date).days <= FRESHNESS_MAX_DAYS
        }
    )
    requested = {market_key(market) for market in markets if market.strip()}
    filtered = [record for record in records if market_key(record.market) in requested] if requested else list(records)

    latest = max((record.arrival_date for record in filtered), default=None)
    stale = latest is None or (today_ist - latest).days > FRESHNESS_MAX_DAYS
    return OfficialMandiPriceResponse(
        data_status="official_daily",
        is_live=False,
        source_name=(
            "AGMARKNET daily snapshot (Open Government Data Platform India)"
            if served_from_snapshot
            else "AGMARKNET via Open Government Data Platform India"
        ),
        source_resource_id=settings.data_gov_in_resource_id,
        source_url=url,
        price_basis="Daily wholesale min, modal, and max price per quintal",
        fetched_at=datetime.now(timezone.utc),
        latest_arrival_date=latest,
        stale=stale,
        records=filtered,
        available_markets=available_markets,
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


async def get_live_catalog(
    *,
    settings: Settings,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> LiveCatalogResponse:
    """Return all active Indian states, commodities, and markets from recent official data."""
    if not settings.official_mandi_data_configured:
        raise HTTPException(status_code=503, detail="Official mandi data is not configured")

    records, synced_at = await _load_snapshot_bundle(settings=settings, client=client, transport=transport)
    if not records and settings.data_gov_in_api_key:
        response = await fetch_official_mandi_prices(
            settings=settings,
            state="",
            commodity="",
            markets=[],
            client=client,
            transport=transport,
        )
        records = response.records

    today_ist = datetime.now(IST_ZONE).date()
    fresh_records = [r for r in records if (today_ist - r.arrival_date).days <= FRESHNESS_MAX_DAYS]
    if not fresh_records:
        fresh_records = list(records)

    crops = sorted({r.commodity for r in fresh_records if r.commodity})
    crop_to_idx = {name: idx for idx, name in enumerate(crops)}
    states = sorted({r.state for r in fresh_records if r.state})
    latest = max((r.arrival_date for r in fresh_records), default=None)

    grouped: dict[tuple[str, str], tuple[str, str, str, set[int]]] = {}
    for item in fresh_records:
        identity = (item.state.casefold(), market_key(item.market))
        entry = grouped.get(identity)
        idx = crop_to_idx.get(item.commodity)
        if entry is None:
            grouped[identity] = (item.market, item.district, item.state, {idx} if idx is not None else set())
        elif idx is not None:
            entry[3].add(idx)

    markets = [
        LiveMarketSummary(
            market=market,
            district=district,
            state=state,
            crop_indices=sorted(indices),
        )
        for market, district, state, indices in sorted(grouped.values(), key=lambda row: (row[2], row[0]))
    ]
    return LiveCatalogResponse(
        synced_at=synced_at,
        latest_arrival_date=latest,
        states=states,
        crops=crops,
        markets=markets,
    )
