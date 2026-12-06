"""
/logs API route — security audit trail.
"""

from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.log import SecurityLogOut
from app.services.log_service import log_service

router = APIRouter(prefix="/logs", tags=["Logs"])


@router.get("", response_model=List[SecurityLogOut])
async def get_logs(
    limit: int = 100,
    db: AsyncSession = Depends(get_db),
):
    """Return the most recent security events, newest first."""
    return await log_service.list_logs(db, limit=limit)
