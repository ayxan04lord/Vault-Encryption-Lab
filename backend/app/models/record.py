"""
EncryptedRecord ORM model.

What is stored
--------------
  encrypted_data   — AES-256-GCM ciphertext of the original JSON payload
                     (hex-encoded nonce + ciphertext + tag)
  encrypted_dek    — Vault-wrapped DEK ("vault:v<N>:<base64>")
  key_version      — Vault key version string at the time of encryption (e.g. "v1")
  algorithm        — Descriptor of the local cipher used ("AES-256-GCM")
  created_at       — UTC timestamp

What is NOT stored
------------------
  - Plaintext DEK
  - Original plaintext payload
"""

from datetime import datetime, timezone

from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class EncryptedRecord(Base):
    __tablename__ = "encrypted_records"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)

    # AES-256-GCM ciphertext — hex(nonce || ciphertext || tag)
    encrypted_data: Mapped[str] = mapped_column(Text, nullable=False)

    # Vault ciphertext of the DEK — safe to store; only Vault can unwrap it
    encrypted_dek: Mapped[str] = mapped_column(Text, nullable=False)

    # Vault key version used when this record was encrypted (e.g. "v1", "v2")
    # Useful for demonstrating key rotation: records made before rotation
    # will show "v1", records made after will show "v2" or higher.
    key_version: Mapped[str] = mapped_column(String(16), nullable=False)

    # Local encryption algorithm descriptor
    algorithm: Mapped[str] = mapped_column(String(32), nullable=False, default="AES-256-GCM")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
