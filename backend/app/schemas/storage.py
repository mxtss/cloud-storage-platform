from datetime import datetime

from pydantic import BaseModel, Field


class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    parent_id: int | None = None


class FolderUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    parent_id: int | None = None


class FolderResponse(BaseModel):
    id: int
    name: str
    parent_id: int | None
    is_trashed: bool
    created_at: datetime
    updated_at: datetime
    starred: bool = False

    model_config = {"from_attributes": True}


class BreadcrumbItem(BaseModel):
    id: int | None
    name: str


class FileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    folder_id: int | None = None


class FileResponse(BaseModel):
    id: int
    name: str
    content_type: str | None
    size_bytes: int
    folder_id: int | None
    is_trashed: bool
    created_at: datetime
    updated_at: datetime
    starred: bool = False

    model_config = {"from_attributes": True}


class DriveListing(BaseModel):
    folders: list[FolderResponse]
    files: list[FileResponse]
    breadcrumbs: list[BreadcrumbItem] = Field(default_factory=list)


class StarRequest(BaseModel):
    target_type: str = Field(pattern="^(file|folder)$")
    target_id: int

