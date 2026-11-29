from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "bol-kisan-api"
    allowed_origins: str = "http://localhost:4173,http://localhost:5173"
    cartesia_api_key: str = ""
    cartesia_model_id: str = "sonic-3.6"
    cartesia_voice_id: str = ""
    cartesia_api_version: str = "2026-08-14"
    request_timeout_seconds: float = 15.0
    voice_catalog_ttl_seconds: int = 3600
    market_data_ttl_seconds: int = 900
    tts_cache_ttl_seconds: int = 3600
    rate_limit_requests_per_minute: int = 60
    data_gov_in_api_key: str = ""
    data_gov_in_resource_id: str = "9ef84268-d588-465a-a308-a864a43d0070"

    model_config = SettingsConfigDict(env_file=".env", str_strip_whitespace=True, extra="ignore")

    @property
    def parsed_allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def cartesia_configured(self) -> bool:
        return bool(self.cartesia_api_key)

    @property
    def official_mandi_data_configured(self) -> bool:
        return bool(self.data_gov_in_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
