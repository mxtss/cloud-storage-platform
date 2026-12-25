from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class ShareCreate(BaseModel):
    target_type: str = Field(pattern="^(file|folder)$")
    target_id: int
    email: EmailStr
    role: str = Field(default="viewer", pattern="^(viewer|editor)$")


class PublicLinkCreate(BaseModel):
    target_type: str = Field(pattern="^(file|folder)$")
    target_id: int
    role: str = Field(default="viewer", pattern="^(viewer|editor)$")
    expires_at: datetime | None = None
    password: str | None = Field(default=None, min_length=8)


class ShareResponse(BaseModel):
    id: int
    target_type: str
    target_id: int
    role: str
    created_at: datetime

    model_config = {"from_attributes": True}


class PublicLinkResponse(BaseModel):
    token: str
    url_path: str
    expires_at: datetime | None

