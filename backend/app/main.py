"""
Vault Encryption Lab — FastAPI application entry point.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import admin, health, logs, records
from app.core.config import get_settings
from app.core.database import init_db
from app.core.logging import setup_logging

settings = get_settings()
setup_logging(settings.log_level)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Run startup tasks before serving requests."""
    # Create database tables if they don't exist
    await init_db()
    yield
    # Shutdown: nothing to clean up for this lab


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Educational project demonstrating envelope encryption with "
        "HashiCorp Vault Transit and AES-256-GCM."
    ),
    lifespan=lifespan,
)

# ── CORS — allow the Vite dev server and the Docker frontend container ────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:3000",
        "http://frontend",         # Docker service name
        "http://vel_frontend",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Register routers ──────────────────────────────────────────────────────────
app.include_router(health.router)
app.include_router(records.router)
app.include_router(admin.router)
app.include_router(logs.router)
