import json
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from app.schemas.comparison import (
    CompareRequest,
    CompareResponse,
    CropSummary,
    LocalizedLabel,
    MandiResult,
    QuantityResult,
)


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


def compare_mandis(request: CompareRequest) -> CompareResponse:
    data = load_demo_data()
    crop = next((item for item in data["crops"] if item["id"] == request.crop_id), None)
    if crop is None:
        raise HTTPException(status_code=404, detail="Crop is not available in the demo dataset")

    mandi_index = {item["id"]: item for item in data["mandis"]}
    requested_ids = [request.mandi_a_id, request.mandi_b_id]
    if any(mandi_id not in mandi_index for mandi_id in requested_ids):
        raise HTTPException(status_code=404, detail="Mandi is not available in the demo dataset")
    if any(mandi_id not in crop["markets"] for mandi_id in requested_ids):
        raise HTTPException(status_code=404, detail="Crop price is unavailable for one of the selected mandis")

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
