"""
/records API routes.

Encryption workflow (write)
---------------------------
1. POST /v1/transit/datakey/plaintext/student-key → get plaintext DEK + encrypted DEK
2. Encrypt the request payload locally with AES-256-GCM using the plaintext DEK
3. Store { encrypted_data, encrypted_dek, key_version } in PostgreSQL
4. Discard the plaintext DEK

Decryption workflow (read)
--------------------------
1. Load the row from PostgreSQL
2. POST /v1/transit/decrypt/student-key with the stored encrypted DEK
3. Vault returns the plaintext DEK
4. Decrypt the payload locally
5. Return the original data to the caller
"""

import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.record import EncryptedRecord
from app.schemas.record import RecordCreate, RecordCreateResponse, RecordDetail, RecordSummary
from app.services.crypto_service import decrypt_data, encrypt_data
from app.services.log_service import log_service
from app.services.vault_service import vault_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/records", tags=["Records"])


def _dek_preview(encrypted_dek: str) -> str:
    """Return first 30 chars of an encrypted DEK — enough to show the version prefix."""
    return encrypted_dek[:30] + "..." if len(encrypted_dek) > 30 else encrypted_dek


@router.post("", response_model=RecordCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_record(
    payload: RecordCreate,
    db: AsyncSession = Depends(get_db),
) -> RecordCreateResponse:
    """
    Encrypt and store a new record.

    The plaintext DEK is used in memory only and is never written anywhere.
    """
    try:
        # ── Step 1: Request a new DEK from Vault ──────────────────────────────
        dek_bundle = await vault_service.generate_data_key()
        plaintext_dek: bytes = dek_bundle["plaintext_dek"]   # raw bytes, ephemeral
        encrypted_dek: str = dek_bundle["encrypted_dek"]     # vault:v<N>:...
        key_version: str = dek_bundle["key_version"]

        # ── Step 2: Encrypt the payload locally ───────────────────────────────
        encrypted = encrypt_data(
            plaintext_dek,
            {"title": payload.title, **payload.data},
        )

        # ── Step 3: Discard the plaintext DEK ─────────────────────────────────
        # Python doesn't expose direct memory zeroing, but we immediately
        # dereference the variable so it becomes eligible for GC.
        del plaintext_dek

        # ── Step 4: Persist ciphertext + encrypted DEK in PostgreSQL ──────────
        record = EncryptedRecord(
            encrypted_data=encrypted["ciphertext"],
            encrypted_dek=encrypted_dek,
            key_version=key_version,
            algorithm=encrypted["algorithm"],
        )
        db.add(record)
        await db.flush()  # populate record.id before logging

        await log_service.add(
            db,
            event_type="ENCRYPT",
            details=f"Record {record.id} encrypted with key version {key_version}",
            record_id=record.id,
            key_version=key_version,
        )

        logger.info("Record created | id=%d key_version=%s", record.id, key_version)

        return RecordCreateResponse(
            id=record.id,
            key_version=record.key_version,
            algorithm=record.algorithm,
            created_at=record.created_at,
        )

    except Exception as exc:
        logger.error("Failed to create record: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Encryption failed: {exc}",
        )


@router.get("", response_model=List[RecordSummary])
async def list_records(
    db: AsyncSession = Depends(get_db),
) -> List[RecordSummary]:
    """Return all records (no decrypted data)."""
    result = await db.execute(
        select(EncryptedRecord).order_by(EncryptedRecord.created_at.desc())
    )
    rows = result.scalars().all()
    return [
        RecordSummary(
            id=r.id,
            key_version=r.key_version,
            algorithm=r.algorithm,
            created_at=r.created_at,
            encrypted_dek_preview=_dek_preview(r.encrypted_dek),
        )
        for r in rows
    ]


@router.get("/{record_id}", response_model=RecordDetail)
async def get_record(
    record_id: int,
    db: AsyncSession = Depends(get_db),
) -> RecordDetail:
    """
    Retrieve and decrypt a single record.

    Workflow:
      1. Load from PostgreSQL.
      2. Ask Vault to decrypt the stored encrypted DEK.
      3. Use the plaintext DEK to decrypt the payload locally.
      4. Discard the plaintext DEK.
      5. Return the original data.
    """
    # ── Step 1: Load record ───────────────────────────────────────────────────
    result = await db.execute(
        select(EncryptedRecord).where(EncryptedRecord.id == record_id)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found")

    try:
        # ── Step 2: Vault decrypts the stored DEK ─────────────────────────────
        plaintext_dek: bytes = await vault_service.decrypt_data_key(record.encrypted_dek)

        # ── Step 3: Decrypt the payload locally ───────────────────────────────
        decrypted = decrypt_data(plaintext_dek, record.encrypted_data)

        # ── Step 4: Discard plaintext DEK ─────────────────────────────────────
        del plaintext_dek

        await log_service.add(
            db,
            event_type="DECRYPT",
            details=f"Record {record.id} decrypted (key version {record.key_version})",
            record_id=record.id,
            key_version=record.key_version,
        )

        logger.info("Record read | id=%d key_version=%s", record.id, record.key_version)

        return RecordDetail(
            id=record.id,
            key_version=record.key_version,
            algorithm=record.algorithm,
            created_at=record.created_at,
            encrypted_dek_preview=_dek_preview(record.encrypted_dek),
            decrypted_data=decrypted,
        )

    except Exception as exc:
        logger.error("Failed to decrypt record %d: %s", record_id, exc)
        await log_service.add(
            db,
            event_type="DECRYPT",
            details=f"Failed to decrypt record {record_id}: {exc}",
            record_id=record_id,
            status="error",
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Decryption failed: {exc}",
        )
