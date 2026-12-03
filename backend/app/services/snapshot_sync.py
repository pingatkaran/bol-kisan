import asyncio
import json
import logging
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from app.core.config import Settings
from app.schemas.comparison import OfficialMandiPrice
from app.services.market_data import (
    DATA_GOV_BASE_URL,
    IST_ZONE,
    PAGE_SIZE,
    market_key,
    merge_official_records,
    normalize_records,
)


logger = logging.getLogger(__name__)
REQUEST_HEADERS = {
    "User-Agent": "bol-kisan/1.0",
    "Accept": "application/json",
}
DEFAULT_CROPS = ("Onion", "Cotton", "Tomato")
ROLLING_WINDOW_DAYS = 2
MAX_CONCURRENT_PAGES = 4
ALL_INDIA_MAX_PAGES = 50


async def _fetch_page(
    *,
    client: httpx.AsyncClient,
    url: str,
    params: dict[str, str | int],
    semaphore: asyncio.Semaphore,
) -> dict[str, Any]:
    async with semaphore:
        for attempt in range(2):
            try:
                response = await client.get(url, params=params, headers=REQUEST_HEADERS, timeout=25.0)
                response.raise_for_status()
                payload = response.json()
                return payload if isinstance(payload, dict) else {}
            except (httpx.HTTPError, ValueError) as exc:
                if attempt == 1:
                    logger.warning("Snapshot page fetch failed offset=%s (%s)", params.get("offset"), type(exc).__name__)
                    return {}
                await asyncio.sleep(0.4)
    return {}


async def _fetch_resource_pages(
    *,
    client: httpx.AsyncClient,
    resource_id: str,
    base_params: dict[str, str | int],
    max_pages: int = ALL_INDIA_MAX_PAGES,
) -> list[OfficialMandiPrice]:
    url = f"{DATA_GOV_BASE_URL}/{resource_id}"
    semaphore = asyncio.Semaphore(MAX_CONCURRENT_PAGES)
    first_payload = await _fetch_page(
        client=client,
        url=url,
        params={**base_params, "limit": PAGE_SIZE, "offset": 0},
        semaphore=semaphore,
    )
    first_batch = first_payload.get("records", [])
    if not isinstance(first_batch, list) or not first_batch:
        return []

    raw_records: list[dict[str, Any]] = list(first_batch)
    total = first_payload.get("total")
    if len(first_batch) >= PAGE_SIZE and isinstance(total, int) and total > PAGE_SIZE:
        needed_pages = min(max_pages, math.ceil(total / PAGE_SIZE))
        tasks = [
            _fetch_page(
                client=client,
                url=url,
                params={**base_params, "limit": PAGE_SIZE, "offset": page * PAGE_SIZE},
                semaphore=semaphore,
            )
            for page in range(1, needed_pages)
        ]
        for page_payload in await asyncio.gather(*tasks):
            batch = page_payload.get("records", [])
            if isinstance(batch, list):
                raw_records.extend(batch)
    return normalize_records(raw_records)


async def sync_official_snapshot(
    *,
    settings: Settings,
    output_path: Path,
    state: str | None = None,
    lookback_days: int = 3,
    window_days: int = ROLLING_WINDOW_DAYS,
    require_live: bool = False,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    """Fetch All-India (or optional state-filtered) daily + recent AGMARKNET records."""
    if not settings.data_gov_in_api_key:
        raise ValueError("DATA_GOV_IN_API_KEY is required to sync official snapshots")

    today_ist = datetime.now(IST_ZONE).date()
    existing_records: list[OfficialMandiPrice] = []
    if output_path.is_file():
        try:
            existing_payload = json.loads(output_path.read_text(encoding="utf-8"))
            if isinstance(existing_payload, dict) and isinstance(existing_payload.get("records"), list):
                existing_records = normalize_records(existing_payload["records"])
        except (OSError, ValueError):
            existing_records = []

    daily_params: dict[str, str | int] = {
        "api-key": settings.data_gov_in_api_key,
        "format": "json",
    }
    if state:
        daily_params["filters[state.keyword]"] = state

    fetched: list[OfficialMandiPrice] = []
    async with httpx.AsyncClient(timeout=25.0, transport=transport) as client:
        fetched.extend(
            await _fetch_resource_pages(
                client=client,
                resource_id=settings.data_gov_in_resource_id,
                base_params=daily_params,
            )
        )

        # Backfill recent days across all reporting mandis so weekend closures keep <=2-day prices.
        for offset in range(1, max(1, lookback_days)):
            target_date = (today_ist - timedelta(days=offset)).strftime("%d/%m/%Y")
            hist_params: dict[str, str | int] = {
                "api-key": settings.data_gov_in_api_key,
                "format": "json",
                "filters[Arrival_Date]": target_date,
            }
            if state:
                hist_params["filters[State]"] = state
            fetched.extend(
                await _fetch_resource_pages(
                    client=client,
                    resource_id=settings.data_gov_in_history_resource_id,
                    base_params=hist_params,
                )
            )

    if require_live and not fetched:
        raise RuntimeError("No records fetched from data.gov.in; refusing to upload existing snapshot")

    merged = merge_official_records(
        fetched,
        existing_records,
        cutoff_days=window_days,
        reference_date=today_ist,
    )
    by_slot: dict[tuple[str, str, str, str], OfficialMandiPrice] = {}
    for item in merged:
        slot = (
            item.state.casefold(),
            market_key(item.market),
            item.commodity.casefold(),
            item.variety.casefold(),
        )
        if slot not in by_slot or item.arrival_date > by_slot[slot].arrival_date:
            by_slot[slot] = item
    compact = sorted(by_slot.values(), key=lambda x: x.arrival_date, reverse=True)
    output_payload = {
        "source_name": "AGMARKNET daily snapshot (Open Government Data Platform India)",
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "state": state or "All India",
        "window_days": window_days,
        "record_count": len(compact),
        "records": [item.model_dump(mode="json") for item in compact],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return output_payload


async def sync_maharashtra_snapshot(
    *,
    settings: Settings,
    output_path: Path,
    state: str = "Maharashtra",
    commodities: tuple[str, ...] = DEFAULT_CROPS,
    lookback_days: int = 3,
    window_days: int = ROLLING_WINDOW_DAYS,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    """Backwards-compatible wrapper that filters All-India or state sync to the requested state."""
    del commodities  # historical backfill uses state/date directly without narrowing commodities
    return await sync_official_snapshot(
        settings=settings,
        output_path=output_path,
        state=state,
        lookback_days=lookback_days,
        window_days=window_days,
        transport=transport,
    )
