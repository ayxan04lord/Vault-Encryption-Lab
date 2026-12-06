from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class SecurityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    details: str
    record_id: Optional[int]
    key_version: Optional[str]
    status: str
    created_at: datetime
