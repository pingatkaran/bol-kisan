import asyncio
import json
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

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
from app.services.market_data import FRESHNESS_MAX_DAYS, IST_ZONE, fetch_official_mandi_prices, market_key


DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "demo_mandis.json"
MAX_QUINTALS = Decimal("1000")

COMMON_CROP_LABELS: dict[str, dict[str, str]] = {
    "wheat": {"hi": "गेहूँ", "mr": "गहू", "gu": "ઘઉં"},
    "potato": {"hi": "आलू", "mr": "बटाटा", "gu": "બટાકા"},
    "soyabean": {"hi": "सोयाबीन", "mr": "सोयाबीन", "gu": "સોયાબીન"},
    "soybean": {"hi": "सोयाबीन", "mr": "सोयाबीन", "gu": "સોયાબીન"},
    "paddy(dhan)(common)": {"hi": "धान", "mr": "भात", "gu": "ડાંગર"},
    "rice": {"hi": "चावल", "mr": "तांदूळ", "gu": "ચોખા"},
    "maize": {"hi": "मक्का", "mr": "मका", "gu": "મકાઈ"},
    "mustard": {"hi": "सरसों", "mr": "मोहरी", "gu": "રાઈ"},
    "groundnut": {"hi": "मूँगफली", "mr": "भुईमूग", "gu": "મગફળી"},
    "garlic": {"hi": "लहसुन", "mr": "लसूण", "gu": "લસણ"},
    "cummin seed(jeera)": {"hi": "जीरा", "mr": "जिरे", "gu": "જીરું"},
    "castor seed": {"hi": "अरंडी", "mr": "एरंडी", "gu": "એરંડા"},
    "banana": {"hi": "केला", "mr": "केळी", "gu": "કેળા"},
    "apple": {"hi": "सेब", "mr": "सफरचंद", "gu": "સફરજન"},
    "green chilli": {"hi": "हरी मिर्च", "mr": "हिरवी मिरची", "gu": "લીલા મરચા"},
    "coriander(leaves)": {"hi": "हरा धनिया", "mr": "कोथिंबीर", "gu": "લીલા ધાણા"},
    "coriander seed": {"hi": "धनिया", "mr": "धणे", "gu": "ધાણા"},
    "turmeric": {"hi": "हल्दी", "mr": "हळद", "gu": "હળદર"},
    "bengal gram(gram)(whole)": {"hi": "चना", "mr": "हरभरा", "gu": "ચણા"},
    "arhar (tur/red gram)(whole)": {"hi": "अरहर (तूर)", "mr": "तूर", "gu": "તુવેર"},
    "green gram (moong)(whole)": {"hi": "मूँग", "mr": "मूग", "gu": "મગ"},
    "black gram (urd beans)(whole)": {"hi": "उड़द", "mr": "उडीद", "gu": "અડદ"},
    "bajra(pearl millet/cumbu)": {"hi": "बाजरा", "mr": "बाजरी", "gu": "બાજરી"},
    "jowar(sorghum)": {"hi": "ज्वार", "mr": "ज्वारी", "gu": "જુવાર"},
    "brinjal": {"hi": "बैंगन", "mr": "वांगी", "gu": "રીંગણ"},
    "cabbage": {"hi": "पत्तागोभी", "mr": "कोबी", "gu": "કોબીજ"},
    "cauliflower": {"hi": "फूलगोभी", "mr": "फ्लॉवर", "gu": "ફુલાવર"},
    "bhindi(ladies finger)": {"hi": "भिंडी", "mr": "भेंडी", "gu": "ભીંડા"},
    "lemon": {"hi": "नींबू", "mr": "लिंबू", "gu": "લીંબુ"},
    "mango": {"hi": "आम", "mr": "आंबा", "gu": "કેરી"},
    "pomegranate": {"hi": "अनार", "mr": "डाळिंब", "gu": "દાડમ"},
    "ginger(green)": {"hi": "अदरक", "mr": "आले", "gu": "આદુ"},
    "sesamum(sesame,gingelly,til)": {"hi": "तिल", "mr": "तीळ", "gu": "તલ"},
}


def _build_crop_label(commodity_name: str) -> LocalizedLabel:
    localized = COMMON_CROP_LABELS.get(commodity_name.strip().casefold())
    if localized:
        return LocalizedLabel(
            en=commodity_name,
            hi=localized["hi"],
            mr=localized["mr"],
            gu=localized["gu"],
        )
    return LocalizedLabel(en=commodity_name, hi=commodity_name, mr=commodity_name, gu=commodity_name)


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
    """Compare official daily modal prices for demo-catalog or All-India markets."""
    active_settings = settings or get_settings()
    data = load_demo_data()
    crop_lookup: dict[str, dict[str, Any]] = {}
    for item in data["crops"]:
        crop_lookup[item["id"].casefold()] = item
        crop_lookup[item["labels"]["en"].casefold()] = item
    mandi_lookup: dict[str, dict[str, Any]] = {}
    for item in data["mandis"]:
        mandi_lookup[item["id"].casefold()] = item
        mandi_lookup[item["labels"]["en"].casefold()] = item

    demo_crop = crop_lookup.get(request.crop_id.strip().casefold())
    commodity_name = demo_crop["labels"]["en"] if demo_crop else request.crop_id.strip()
    crop_summary = (
        CropSummary(id=demo_crop["id"], labels=LocalizedLabel(**demo_crop["labels"]))
        if demo_crop
        else CropSummary(id=commodity_name, labels=_build_crop_label(commodity_name))
    )

    slots = []
    for raw_mandi, raw_state, raw_transport in (
        (request.mandi_a_id, request.state_a, request.transport_a_inr),
        (request.mandi_b_id, request.state_b, request.transport_b_inr),
    ):
        demo_m = mandi_lookup.get(raw_mandi.strip().casefold())
        mandi_id = demo_m["id"] if demo_m else raw_mandi.strip()
        display_name = demo_m["labels"]["en"] if demo_m else raw_mandi.strip()
        target_state = (raw_state or "").strip() or None
        slots.append((mandi_id, display_name, target_state, demo_m, raw_transport))

    all_demo = (
        demo_crop is not None
        and all(slot[3] is not None for slot in slots)
        and not any(slot[2] for slot in slots)
    )

    all_records: list[OfficialMandiPrice] = []
    source_name = "AGMARKNET via Open Government Data Platform India"
    price_basis = "Daily wholesale min, modal, and max price per quintal"
    demo_hint_markets: list[str] = []

    if all_demo:
        official = await fetch_official_mandi_prices(
            settings=active_settings,
            state="Maharashtra",
            commodity=commodity_name,
            markets=[slot[1] for slot in slots],
            client=client,
            transport=transport,
        )
        all_records = official.records
        source_name = official.source_name
        price_basis = official.price_basis
        demo_hint_markets = official.available_markets
    elif active_settings.official_snapshot_configured or not any(slot[2] for slot in slots):
        official = await fetch_official_mandi_prices(
            settings=active_settings,
            state="",
            commodity=commodity_name,
            markets=[],
            client=client,
            transport=transport,
        )
        all_records = official.records
        source_name = official.source_name
        price_basis = official.price_basis
        demo_hint_markets = official.available_markets
    else:
        unique_states = sorted({slot[2] for slot in slots if slot[2]})
        responses = await asyncio.gather(
            *[
                fetch_official_mandi_prices(
                    settings=active_settings,
                    state=target_state,
                    commodity=commodity_name,
                    markets=[],
                    client=client,
                    transport=transport,
                )
                for target_state in unique_states
            ]
        )
        for resp in responses:
            all_records.extend(resp.records)
            source_name = resp.source_name
            price_basis = resp.price_basis
            demo_hint_markets.extend(resp.available_markets)

    matched_records: list[OfficialMandiPrice] = []
    missing_names: list[str] = []
    for _, name, target_state, _, _ in slots:
        candidates = (
            [r for r in all_records if r.state.casefold() == target_state.casefold()]
            if target_state
            else all_records
        )
        by_market = _select_latest_records(candidates)
        found = by_market.get(market_key(name))
        if found is None:
            missing_names.append(f"{name} ({target_state})" if target_state else name)
        else:
            matched_records.append(found)

    today_ist = datetime.now(IST_ZONE).date()
    if missing_names:
        requested_keys = {market_key(slot[1]) for slot in slots}
        fresh_pool = [
            r
            for r in all_records
            if (today_ist - r.arrival_date).days <= FRESHNESS_MAX_DAYS
            and market_key(r.market) not in requested_keys
        ]
        if fresh_pool:
            seen_hints: list[str] = []
            for rec in fresh_pool:
                label = f"{rec.market} ({rec.state})"
                if label not in seen_hints:
                    seen_hints.append(label)
                if len(seen_hints) >= 5:
                    break
            hint_list = seen_hints
        else:
            available_keys = {market_key(item) for item in demo_hint_markets}
            hint_list = [
                item["labels"]["en"]
                for item in data["mandis"]
                if market_key(item["labels"]["en"]) not in requested_keys
                and market_key(item["labels"]["en"]) in available_keys
            ]
            if not hint_list:
                hint_list = [m for m in demo_hint_markets if market_key(m) not in requested_keys][:5]
        hint = f" Recent prices are available for: {', '.join(hint_list)}." if hint_list else ""
        raise HTTPException(
            status_code=424,
            detail=f"No official daily price was found for: {', '.join(missing_names)}.{hint}".strip(),
        )

    if (
        matched_records[0].state.casefold() == matched_records[1].state.casefold()
        and market_key(matched_records[0].market) == market_key(matched_records[1].market)
    ):
        raise HTTPException(status_code=422, detail="Choose two different mandis")

    latest_date = max(r.arrival_date for r in matched_records)
    oldest_matched = min(r.arrival_date for r in matched_records)
    stale = (today_ist - oldest_matched).days > FRESHNESS_MAX_DAYS
    if stale:
        raise HTTPException(
            status_code=424,
            detail="Official mandi prices are more than two days old. Use Demo mode or try Live later.",
        )

    cross_state = len({r.state.casefold() for r in matched_records}) > 1
    quantity_quintals = _to_quintals(request.quantity, request.quantity_unit)
    results: list[MandiResult] = []
    any_missing_transport = False
    for (mandi_id, name, _, demo_m, explicit_transport), record in zip(slots, matched_records):
        if explicit_transport is not None:
            transport_cost = explicit_transport
        elif demo_crop is not None and demo_m is not None and demo_m["id"] in demo_crop["markets"]:
            transport_cost = int(demo_crop["markets"][demo_m["id"]]["transport_cost_per_lot_inr"])
        else:
            transport_cost = 0
            any_missing_transport = True
        gross = _round_inr(quantity_quintals * record.modal_price_per_quintal_inr)
        display_label = (
            name
            if demo_m is not None
            else (f"{record.market} ({record.state})" if cross_state else record.market)
        )
        results.append(
            MandiResult(
                mandi_id=mandi_id,
                mandi_name=display_label,
                price_per_quintal_inr=record.modal_price_per_quintal_inr,
                gross_proceeds_inr=gross,
                transport_cost_per_lot_inr=transport_cost,
                estimated_net_proceeds_inr=gross - transport_cost,
                variety=record.variety or None,
                arrival_date=record.arrival_date,
            )
        )

    difference = abs(results[0].estimated_net_proceeds_inr - results[1].estimated_net_proceeds_inr)
    disclaimer = (
        "Official daily wholesale modal prices; transport charges are not deducted for open markets. Confirm today's price and actual charges before deciding."
        if any_missing_transport
        else "Official daily wholesale modal prices; transport is an estimate. Confirm today's price and actual charges before deciding."
    )
    return CompareResponse(
        data_status="official_daily",
        is_live=False,
        dataset_version=f"AGMARKNET/{latest_date}",
        prepared_at=str(latest_date),
        crop=crop_summary,
        quantity=QuantityResult(
            entered_value=request.quantity,
            entered_unit=request.quantity_unit,
            quintals=quantity_quintals,
        ),
        results=results,
        recommended_mandi_id=None if not difference else max(results, key=lambda item: item.estimated_net_proceeds_inr).mandi_id,
        net_difference_inr=difference,
        outcome="tie" if not difference else "recommendation",
        disclaimer=disclaimer,
        excluded_costs=data["excluded_costs"],
        source_name=source_name,
        latest_arrival_date=latest_date,
        stale=stale,
        price_basis=price_basis,
    )
