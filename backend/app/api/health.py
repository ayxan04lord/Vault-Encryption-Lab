"""
/health API route — returns status of Vault and PostgreSQL.
"""

import logging

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.services.vault_service import vault_service

logger = logging.getLogger(__name__)
settings = get_settings()
router = APIRouter(tags=["Health"])


@router.get("/health")
async def health(db: AsyncSession = Depends(get_db)):
    """
    Aggregate health check for the dashboard.
    Returns connectivity status for Vault and PostgreSQL.
    """
    # ── PostgreSQL ─────────────────────────────────────────────────────────────
    try:
        await db.execute(text("SELECT 1"))
        pg_status = {"reachable": True}
    except Exception as exc:
        logger.warning("PostgreSQL health check failed: %s", exc)
        pg_status = {"reachable": False, "error": str(exc)}

    # ── Vault ──────────────────────────────────────────────────────────────────
    vault_status = await vault_service.health()

    # ── Record count ───────────────────────────────────────────────────────────
    try:
        from sqlalchemy import func, select
        from app.models.record import EncryptedRecord
        result = await db.execute(select(func.count()).select_from(EncryptedRecord))
        record_count = result.scalar_one()
    except Exception:
        record_count = None

    # ── Key info ───────────────────────────────────────────────────────────────
    try:
        key_info = await vault_service.get_key_info()
        current_key_version = key_info.get("latest_version")
    except Exception:
        key_info = None
        current_key_version = None

    overall = "healthy" if (pg_status["reachable"] and vault_status["reachable"]) else "degraded"

    return {
        "status": overall,
        "app": settings.app_name,
        "version": settings.app_version,
        "postgres": pg_status,
        "vault": vault_status,
        "record_count": record_count,
        "current_key_version": current_key_version,
    }
