"""
/admin API routes — key management operations.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.services.log_service import log_service
from app.services.vault_service import vault_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["Admin"])


@router.post("/rotate-key")
async def rotate_key(db: AsyncSession = Depends(get_db)):
    """
    Rotate the Transit key (student-key).

    After rotation:
    - New writes use the new key version.
    - Old records can still be decrypted because Vault retains all previous
      key versions. This is the core of envelope encryption resilience.
    """
    try:
        result = await vault_service.rotate_key()

        await log_service.add(
            db,
            event_type="KEY_ROTATE",
            details=f"student-key rotated to version {result.get('latest_version')}",
            key_version=str(result.get("latest_version")),
        )

        return {
            "message": "Key rotated successfully.",
            "key_info": result,
        }
    except Exception as exc:
        logger.error("Key rotation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Key rotation failed: {exc}",
        )


@router.get("/key-info")
async def get_key_info():
    """Return current Transit key metadata."""
    try:
        return await vault_service.get_key_info()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not retrieve key info: {exc}",
        )
