"""
SecurityLog ORM model — audit trail for the Security Logs page.
"""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SecurityLog(Base):
    __tablename__ = "security_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)

    # Event types: ENCRYPT, DECRYPT, KEY_ROTATE, HEALTH_CHECK, ERROR
    event_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)

    # Human-readable description — must NOT contain plaintext DEK values
    details: Mapped[str] = mapped_column(Text, nullable=False)

    # Optional reference to the EncryptedRecord involved
    record_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Vault key version at the time of the event
    key_version: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)

    # "success" or "error"
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="success")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
