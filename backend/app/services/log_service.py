"""
Security event log service.
Persists encryption, decryption and key-rotation events to the database
so the frontend Security Logs page can display a complete audit trail.
"""

import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.security_log import SecurityLog

logger = logging.getLogger(__name__)


class LogService:
    async def add(
        self,
        db: AsyncSession,
        event_type: str,
        details: str,
        record_id: Optional[int] = None,
        key_version: Optional[str] = None,
        status: str = "success",
    ) -> SecurityLog:
        entry = SecurityLog(
            event_type=event_type,
            details=details,
            record_id=record_id,
            key_version=key_version,
            status=status,
            created_at=datetime.now(timezone.utc),
        )
        db.add(entry)
        await db.flush()  # get the generated id without full commit
        logger.info("Security event | type=%s status=%s", event_type, status)
        return entry

    async def list_logs(
        self, db: AsyncSession, limit: int = 100
    ) -> list[SecurityLog]:
        result = await db.execute(
            select(SecurityLog).order_by(SecurityLog.created_at.desc()).limit(limit)
        )
        return list(result.scalars().all())


log_service = LogService()
