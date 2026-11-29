import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from app.core.config import Settings
from app.schemas.comparison import OfficialMandiPrice
from app.services.market_data import (
    DATA_GOV_BASE_URL,
    IST_ZONE,
    MAX_PAGES,
    PAGE_SIZE,
    merge_official_records,
    normalize_records,
)


logger = logging.getLogger(__name__)
REQUEST_HEADERS = {
    "User-Agent": "bol-kisan/1.0",
    "Accept": "application/json",
}
DEFAULT_CROPS = ("Onion", "Cotton", "Tomato")
ROLLING_WINDOW_DAYS = 15


async def _fetch_resource_pages(
    *,
    client: httpx.AsyncClient,
    resource_id: str,
    base_params: dict[str, str | int],
    max_pages: int = MAX_PAGES,
) -> list[OfficialMandiPrice]:
    url = f"{DATA_GOV_BASE_URL}/{resource_id}"
    raw_records: list[dict[str, Any]] = []
    for page in range(max_pages):
        params = {**base_params, "limit": PAGE_SIZE, "offset": page * PAGE_SIZE}
        response = await client.get(url, params=params, headers=REQUEST_HEADERS, timeout=25.0)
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
    """Fetch recent daily + multi-day AGMARKNET batches and update a rolling snapshot file."""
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

    fetched: list[OfficialMandiPrice] = []
    async with httpx.AsyncClient(timeout=25.0, transport=transport) as client:
        # Daily batch endpoint returns the latest reporting batch cleanly in one paginated sweep.
        fetched.extend(
            await _fetch_resource_pages(
                client=client,
                resource_id=settings.data_gov_in_resource_id,
                base_params={
                    "api-key": settings.data_gov_in_api_key,
                    "format": "json",
                    "filters[state.keyword]": state,
                },
            )
        )

        # Backfill recent days from the variety-wise dataset so weekend/holiday APMC closures retain <=2 day prices.
        for offset in range(1, max(1, lookback_days)):
            target_date = (today_ist - timedelta(days=offset)).strftime("%d/%m/%Y")
            for commodity in commodities:
                for attempt in range(2):
                    try:
                        fetched.extend(
                            await _fetch_resource_pages(
                                client=client,
                                resource_id=settings.data_gov_in_history_resource_id,
                                base_params={
                                    "api-key": settings.data_gov_in_api_key,
                                    "format": "json",
                                    "filters[State]": state,
                                    "filters[Commodity]": commodity,
                                    "filters[Arrival_Date]": target_date,
                                },
                                max_pages=2,
                            )
                        )
                        break
                    except httpx.HTTPError as exc:
                        if attempt == 1:
                            logger.warning("Snapshot backfill skipped %s %s (%s)", target_date, commodity, type(exc).__name__)
                        else:
                            await asyncio.sleep(0.5)

    merged = merge_official_records(
        fetched,
        existing_records,
        cutoff_days=window_days,
        reference_date=today_ist,
    )
    output_payload = {
        "source_name": "AGMARKNET daily snapshot (Open Government Data Platform India)",
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "state": state,
        "window_days": window_days,
        "record_count": len(merged),
        "records": [item.model_dump(mode="json") for item in merged],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return output_payload
