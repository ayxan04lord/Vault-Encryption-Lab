"""
Pydantic schemas for the /records API.

API responses deliberately omit encrypted_dek and encrypted_data —
those fields are internal implementation details the caller doesn't need.
The decrypted payload is returned only on explicit GET /records/{id}.
"""

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field


class RecordCreate(BaseModel):
    """Request body for POST /records."""
    title: str = Field(..., min_length=1, max_length=200, examples=["Student grade"])
    data: dict[str, Any] = Field(
        ...,
        examples=[{"name": "Alice", "grade": "A", "score": 97}],
    )


class RecordSummary(BaseModel):
    """Response for list endpoints — no decrypted data exposed."""
    model_config = ConfigDict(from_attributes=True)

    id: int
    key_version: str
    algorithm: str
    created_at: datetime

    # Expose only the first 20 chars of encrypted_dek so the demo UI can
    # show that pre-rotation and post-rotation records have different prefixes.
    encrypted_dek_preview: Optional[str] = None


class RecordDetail(BaseModel):
    """Response for GET /records/{id} — includes decrypted payload."""
    id: int
    key_version: str
    algorithm: str
    created_at: datetime
    encrypted_dek_preview: str
    # Decrypted payload — only present when the caller explicitly requests it
    decrypted_data: dict[str, Any]


class RecordCreateResponse(BaseModel):
    """Response for POST /records."""
    id: int
    key_version: str
    algorithm: str
    created_at: datetime
    message: str = "Record encrypted and stored successfully."
