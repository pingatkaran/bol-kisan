from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.core.config import get_settings


settings = get_settings()
app = FastAPI(
    title="Bol Kisan API",
    description="Deterministic mandi comparison API using clearly labelled demonstration data.",
    version="1.0.0",
)

if settings.parsed_allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.parsed_allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

app.include_router(router)


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "demo_data_available": True,
        "optional_tts_configured": settings.cartesia_configured,
    }
