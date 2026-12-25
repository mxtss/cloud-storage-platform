from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import File, Folder, Star, StarTarget, User
from app.schemas.storage import BreadcrumbItem, DriveListing, FolderCreate, FolderResponse, FolderUpdate
from app.utils.dependencies import get_current_user


router = APIRouter()


def _starred_ids(db: Session, user_id: int, target_type: StarTarget) -> set[int]:
    rows = db.scalars(select(Star.target_id).where(Star.user_id == user_id, Star.target_type == target_type)).all()
    return set(rows)


def _serialize_folder(folder: Folder, starred: set[int]) -> FolderResponse:
    data = FolderResponse.model_validate(folder)
    data.starred = folder.id in starred
    return data


def _serialize_file(file: File, starred: set[int]):
    from app.schemas.storage import FileResponse

    data = FileResponse.model_validate(file)
    data.starred = file.id in starred
    return data


def _breadcrumbs(db: Session, folder_id: int | None, user_id: int) -> list[BreadcrumbItem]:
    items = [BreadcrumbItem(id=None, name="My Drive")]
    current_id = folder_id
    visited: set[int] = set()
    folders: list[Folder] = []

    while current_id is not None:
        if current_id in visited:
            raise HTTPException(status_code=400, detail="Folder hierarchy contains a cycle")
        visited.add(current_id)

        folder = db.get(Folder, current_id)
        if not folder or folder.owner_id != user_id:
            raise HTTPException(status_code=404, detail="Folder not found")

        folders.append(folder)
        current_id = folder.parent_id

    items.extend(
        BreadcrumbItem(id=folder.id, name=folder.name)
        for folder in reversed(folders)
    )
    return items


@router.get("", response_model=DriveListing)
def list_drive(
    folder_id: int | None = Query(default=None),
    view: str = Query(default="drive", pattern="^(drive|trash|starred)$"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    folder_stars = _starred_ids(db, user.id, StarTarget.folder)
    file_stars = _starred_ids(db, user.id, StarTarget.file)

    folder_query = select(Folder).where(Folder.owner_id == user.id)
    file_query = select(File).where(File.owner_id == user.id)

    if view == "trash":
        folder_query = folder_query.where(Folder.is_trashed.is_(True))
        file_query = file_query.where(File.is_trashed.is_(True))
    elif view == "starred":
        folder_query = folder_query.where(Folder.id.in_(folder_stars or {-1}), Folder.is_trashed.is_(False))
        file_query = file_query.where(File.id.in_(file_stars or {-1}), File.is_trashed.is_(False))
    else:
        folder_query = folder_query.where(Folder.parent_id == folder_id, Folder.is_trashed.is_(False))
        file_query = file_query.where(File.folder_id == folder_id, File.is_trashed.is_(False))

    if search:
        like = f"%{search}%"
        folder_query = folder_query.where(Folder.name.ilike(like))
        file_query = file_query.where(or_(File.name.ilike(like), File.content_type.ilike(like)))

    folders = db.scalars(folder_query.order_by(Folder.name)).all()
    files = db.scalars(file_query.order_by(File.name)).all()
    return DriveListing(
        folders=[_serialize_folder(folder, folder_stars) for folder in folders],
        files=[_serialize_file(file, file_stars) for file in files],
        breadcrumbs=_breadcrumbs(db, folder_id, user.id) if view == "drive" else [],
    )


@router.post("", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
def create_folder(payload: FolderCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.parent_id:
        parent = db.get(Folder, payload.parent_id)
        if not parent or parent.owner_id != user.id:
            raise HTTPException(status_code=404, detail="Parent folder not found")
    folder = Folder(name=payload.name, parent_id=payload.parent_id, owner_id=user.id)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return _serialize_folder(folder, set())


@router.patch("/{folder_id}", response_model=FolderResponse)
def update_folder(folder_id: int, payload: FolderUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    folder = db.get(Folder, folder_id)
    if not folder or folder.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Folder not found")
    if payload.name is not None:
        folder.name = payload.name
    if "parent_id" in payload.model_fields_set:
        if payload.parent_id == folder.id:
            raise HTTPException(status_code=400, detail="A folder cannot be moved into itself")
        parent = db.get(Folder, payload.parent_id) if payload.parent_id is not None else None
        if payload.parent_id is not None and (not parent or parent.owner_id != user.id):
            raise HTTPException(status_code=404, detail="Parent folder not found")
        ancestor = parent
        while ancestor:
            if ancestor.id == folder.id:
                raise HTTPException(status_code=400, detail="A folder cannot be moved into its own subfolder")
            ancestor = db.get(Folder, ancestor.parent_id) if ancestor.parent_id is not None else None
        folder.parent_id = payload.parent_id
    db.commit()
    db.refresh(folder)
    return _serialize_folder(folder, _starred_ids(db, user.id, StarTarget.folder))


@router.delete("/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
def trash_folder(folder_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    folder = db.get(Folder, folder_id)
    if not folder or folder.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Folder not found")
    folder.is_trashed = True
    db.commit()


@router.post("/{folder_id}/restore", response_model=FolderResponse)
def restore_folder(folder_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    folder = db.get(Folder, folder_id)
    if not folder or folder.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Folder not found")
    folder.is_trashed = False
    db.commit()
    db.refresh(folder)
    return _serialize_folder(folder, _starred_ids(db, user.id, StarTarget.folder))

