from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.core.config import get_settings


settings = get_settings()
app = FastAPI(
    title="Bol Kisan API",
    description="Deterministic mandi comparison API using clearly labelled demonstration data.",
    version="1.0.1",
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
        "official_mandi_data_configured": settings.official_mandi_data_configured,
    }


# The root Render image includes the production frontend here. Local development
# and Docker Compose keep using the separate Vite/Nginx frontend service.
static_dir = Path(__file__).resolve().parents[1] / "static"
if static_dir.is_dir():
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
