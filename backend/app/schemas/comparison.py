from decimal import Decimal
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.core.normalization import market_key


QuantityUnit = Literal["quintal", "kg"]
DataMode = Literal["demo", "live"]


class CompareRequest(BaseModel):
    crop_id: str = Field(min_length=1, max_length=120)
    quantity: Decimal = Field(gt=0, le=100000)
    quantity_unit: QuantityUnit
    mandi_a_id: str = Field(min_length=1, max_length=160)
    mandi_b_id: str = Field(min_length=1, max_length=160)
    state_a: str | None = Field(default=None, max_length=80)
    state_b: str | None = Field(default=None, max_length=80)
    transport_a_inr: int | None = Field(default=None, ge=0, le=500000)
    transport_b_inr: int | None = Field(default=None, ge=0, le=500000)
    confirmed_by_user: Literal[True]
    data_mode: DataMode = "demo"

    @model_validator(mode="after")
    def mandis_must_differ(self) -> "CompareRequest":
        state_a = (self.state_a or "").strip().casefold()
        state_b = (self.state_b or "").strip().casefold()
        same_key = market_key(self.mandi_a_id) == market_key(self.mandi_b_id)
        same_state = not state_a or not state_b or state_a == state_b
        if same_key and same_state:
            raise ValueError("Choose two different mandis")
        return self


class LocalizedLabel(BaseModel):
    en: str
    hi: str
    mr: str
    gu: str | None = None


class CropSummary(BaseModel):
    id: str
    labels: LocalizedLabel


class MandiSummary(BaseModel):
    id: str
    labels: LocalizedLabel
    aliases: list[str]


class QuantityResult(BaseModel):
    entered_value: Decimal
    entered_unit: QuantityUnit
    quintals: Decimal


class MandiResult(BaseModel):
    mandi_id: str
    mandi_name: str
    price_per_quintal_inr: int
    gross_proceeds_inr: int
    transport_cost_per_lot_inr: int
    estimated_net_proceeds_inr: int
    variety: str | None = None
    arrival_date: date | None = None


class CompareResponse(BaseModel):
    data_status: Literal["demo", "official_daily"]
    is_live: Literal[False]
    dataset_version: str
    prepared_at: str
    crop: CropSummary
    quantity: QuantityResult
    results: list[MandiResult]
    recommended_mandi_id: str | None
    net_difference_inr: int
    outcome: Literal["recommendation", "tie"]
    disclaimer: str
    excluded_costs: list[str]
    source_name: str | None = None
    latest_arrival_date: date | None = None
    stale: bool = False
    price_basis: str | None = None


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=800)
    language: str = Field(pattern=r"^[a-z]{2,3}-IN$")
    voice_id: str | None = Field(
        default=None,
        pattern=r"^[0-9a-fA-F-]{36}$",
        description="Optional Cartesia voice UUID selected from /api/voices.",
    )
    audio_format: Literal["wav", "mp3"] = "wav"


class IndianVoice(BaseModel):
    id: str
    name: str
    language: str
    language_name: str
    gender: str
    tagline: str


class VoiceCatalogResponse(BaseModel):
    voices: list[IndianVoice]
    count: int
    default_voice_ids: dict[str, str]


class OfficialMandiPrice(BaseModel):
    state: str
    district: str
    market: str
    commodity: str
    variety: str
    grade: str
    arrival_date: date
    min_price_per_quintal_inr: int
    max_price_per_quintal_inr: int
    modal_price_per_quintal_inr: int


class OfficialMandiPriceResponse(BaseModel):
    data_status: Literal["official_daily"]
    is_live: Literal[False]
    source_name: str
    source_resource_id: str
    source_url: str
    price_basis: str
    fetched_at: datetime
    latest_arrival_date: date | None
    stale: bool
    records: list[OfficialMandiPrice]
    available_markets: list[str] = Field(default_factory=list)


class LiveMarketSummary(BaseModel):
    market: str
    district: str
    state: str
    crop_indices: list[int]


class LiveCatalogResponse(BaseModel):
    synced_at: str | None = None
    latest_arrival_date: date | None = None
    states: list[str]
    crops: list[str]
    markets: list[LiveMarketSummary]
