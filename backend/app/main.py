from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.core.config import get_settings


settings = get_settings()


@asynccontextmanager
async def lifespan(application: FastAPI):
    limits = httpx.Limits(max_connections=50, max_keepalive_connections=20)
    application.state.http_client = httpx.AsyncClient(
        timeout=settings.request_timeout_seconds,
        limits=limits,
    )
    try:
        yield
    finally:
        await application.state.http_client.aclose()


app = FastAPI(
    title="Bol Kisan API",
    description="Deterministic mandi comparison API using clearly labelled demonstration data.",
    version="1.0.1",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)

if settings.parsed_allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.parsed_allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )


@app.middleware("http")
async def add_static_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if request.method in {"GET", "HEAD"} and response.status_code == 200 and "cache-control" not in response.headers:
        if path.startswith("/assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path in {"/", "/index.html", "/manifest.webmanifest"}:
            response.headers["Cache-Control"] = "no-cache"
    return response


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
