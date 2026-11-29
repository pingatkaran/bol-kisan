import json
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from pathlib import Path
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import Settings, get_settings
from app.schemas.comparison import (
    CompareRequest,
    CompareResponse,
    CropSummary,
    LocalizedLabel,
    MandiResult,
    OfficialMandiPrice,
    QuantityResult,
)
from app.services.market_data import fetch_official_mandi_prices, market_key


DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "demo_mandis.json"
MAX_QUINTALS = Decimal("1000")


@lru_cache
def load_demo_data() -> dict[str, Any]:
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))


def _to_quintals(quantity: Decimal, unit: str) -> Decimal:
    converted = quantity if unit == "quintal" else quantity / Decimal("100")
    if converted > MAX_QUINTALS:
        raise HTTPException(status_code=422, detail="Quantity cannot exceed 1,000 quintals in this demo")
    return converted


def _round_inr(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _validate_crop_and_mandis(
    data: dict[str, Any],
    request: CompareRequest,
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    crop = next((item for item in data["crops"] if item["id"] == request.crop_id), None)
    if crop is None:
        raise HTTPException(status_code=404, detail="Crop is not available in the demo dataset")

    mandi_index = {item["id"]: item for item in data["mandis"]}
    requested_ids = [request.mandi_a_id, request.mandi_b_id]
    if any(mandi_id not in mandi_index for mandi_id in requested_ids):
        raise HTTPException(status_code=404, detail="Mandi is not available in the demo dataset")
    if any(mandi_id not in crop["markets"] for mandi_id in requested_ids):
        raise HTTPException(status_code=404, detail="Crop price is unavailable for one of the selected mandis")
    return crop, mandi_index


def _select_latest_records(records: list[OfficialMandiPrice]) -> dict[str, OfficialMandiPrice]:
    """Keep the newest arrival record per market, breaking same-day variety ties deterministically."""
    selected: dict[str, OfficialMandiPrice] = {}
    for record in records:
        key = market_key(record.market)
        existing = selected.get(key)
        if existing is None:
            selected[key] = record
            continue
        if record.arrival_date > existing.arrival_date:
            selected[key] = record
            continue
        if record.arrival_date == existing.arrival_date:
            # Prefer common generic benchmarks ("Other", "Local", "FAQ") when multiple varieties arrive same day.
            existing_rank = (0 if existing.variety.casefold() in {"other", "local", "faq", ""} else 1, existing.variety.casefold())
            candidate_rank = (0 if record.variety.casefold() in {"other", "local", "faq", ""} else 1, record.variety.casefold())
            if candidate_rank < existing_rank:
                selected[key] = record
    return selected


def compare_mandis(request: CompareRequest) -> CompareResponse:
    data = load_demo_data()
    crop, mandi_index = _validate_crop_and_mandis(data, request)
    requested_ids = [request.mandi_a_id, request.mandi_b_id]

    quantity_quintals = _to_quintals(request.quantity, request.quantity_unit)
    results: list[MandiResult] = []
    for mandi_id in requested_ids:
        market = crop["markets"][mandi_id]
        price = int(market["price_per_quintal_inr"])
        transport = int(market["transport_cost_per_lot_inr"])
        gross = _round_inr(quantity_quintals * price)
        results.append(
            MandiResult(
                mandi_id=mandi_id,
                mandi_name=mandi_index[mandi_id]["labels"]["en"],
                price_per_quintal_inr=price,
                gross_proceeds_inr=gross,
                transport_cost_per_lot_inr=transport,
                estimated_net_proceeds_inr=gross - transport,
            )
        )

    first, second = results
    difference = abs(first.estimated_net_proceeds_inr - second.estimated_net_proceeds_inr)
    winner = None
    outcome = "tie"
    if difference:
        winner = max(results, key=lambda result: result.estimated_net_proceeds_inr).mandi_id
        outcome = "recommendation"

    return CompareResponse(
        data_status="demo",
        is_live=False,
        dataset_version=data["dataset_version"],
        prepared_at=data["prepared_at"],
        crop=CropSummary(id=crop["id"], labels=LocalizedLabel(**crop["labels"])),
        quantity=QuantityResult(
            entered_value=request.quantity,
            entered_unit=request.quantity_unit,
            quintals=quantity_quintals,
        ),
        results=results,
        recommended_mandi_id=winner,
        net_difference_inr=difference,
        outcome=outcome,
        disclaimer=data["disclaimer"],
        excluded_costs=data["excluded_costs"],
    )


async def compare_live_mandis(
    request: CompareRequest,
    *,
    settings: Settings | None = None,
    client: httpx.AsyncClient | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> CompareResponse:
    """Use official daily modal prices with the demo transport estimate."""
    active_settings = settings or get_settings()
    data = load_demo_data()
    crop, mandis = _validate_crop_and_mandis(data, request)
    requested_ids = [request.mandi_a_id, request.mandi_b_id]
    names = [mandis[mandi_id]["labels"]["en"] for mandi_id in requested_ids]

    official = await fetch_official_mandi_prices(
        settings=active_settings,
        state="Maharashtra",
        commodity=crop["labels"]["en"],
        markets=names,
        client=client,
        transport=transport,
    )
    records = _select_latest_records(official.records)
    missing = [name for name in names if market_key(name) not in records]
    if missing:
        available_keys = {market_key(item) for item in official.available_markets}
        suggested = [
            item["labels"]["en"]
            for item in data["mandis"]
            if item["id"] not in requested_ids and market_key(item["labels"]["en"]) in available_keys
        ]
        hint = f" Recent prices are available for: {', '.join(suggested)}." if suggested else ""
        raise HTTPException(
            status_code=424,
            detail=f"No official daily price was found for: {', '.join(missing)}.{hint}".strip(),
        )
    if official.stale:
        raise HTTPException(
            status_code=424,
            detail="Official mandi prices are more than two days old. Use Demo mode or try Live later.",
        )

    quantity_quintals = _to_quintals(request.quantity, request.quantity_unit)
    results: list[MandiResult] = []
    for mandi_id, name in zip(requested_ids, names):
        record = records[market_key(name)]
        transport_cost = int(crop["markets"][mandi_id]["transport_cost_per_lot_inr"])
        gross = _round_inr(quantity_quintals * record.modal_price_per_quintal_inr)
        results.append(
            MandiResult(
                mandi_id=mandi_id,
                mandi_name=name,
                price_per_quintal_inr=record.modal_price_per_quintal_inr,
                gross_proceeds_inr=gross,
                transport_cost_per_lot_inr=transport_cost,
                estimated_net_proceeds_inr=gross - transport_cost,
                variety=record.variety or None,
                arrival_date=record.arrival_date,
            )
        )

    difference = abs(results[0].estimated_net_proceeds_inr - results[1].estimated_net_proceeds_inr)
    return CompareResponse(
        data_status="official_daily",
        is_live=False,
        dataset_version=f"AGMARKNET/{official.latest_arrival_date}",
        prepared_at=str(official.latest_arrival_date),
        crop=CropSummary(id=crop["id"], labels=LocalizedLabel(**crop["labels"])),
        quantity=QuantityResult(
            entered_value=request.quantity,
            entered_unit=request.quantity_unit,
            quintals=quantity_quintals,
        ),
        results=results,
        recommended_mandi_id=None if not difference else max(results, key=lambda item: item.estimated_net_proceeds_inr).mandi_id,
        net_difference_inr=difference,
        outcome="tie" if not difference else "recommendation",
        disclaimer="Official daily wholesale modal prices; transport is an estimate. Confirm today's price and actual charges before deciding.",
        excluded_costs=data["excluded_costs"],
        source_name=official.source_name,
        latest_arrival_date=official.latest_arrival_date,
        stale=official.stale,
        price_basis=official.price_basis,
    )
