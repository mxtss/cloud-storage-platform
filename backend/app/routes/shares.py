from datetime import datetime, timezone
from pathlib import Path
from secrets import token_urlsafe
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import or_,select
from sqlalchemy.orm import Session
from app.core.security import hash_password, verify_password
from fastapi import Query
from app.db import get_db
from app.models import File, Folder, LinkShare, Share, ShareRole, User
from app.schemas.sharing import PublicLinkCreate, PublicLinkResponse, ShareCreate, ShareResponse
from app.utils.dependencies import get_current_user
router = APIRouter()
def _ensure_owner(db: Session, user_id: int, target_type: str, target_id: int):
    model = File if target_type == "file" else Folder
    target = db.get(model, target_id)
    if not target or target.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Target not found")
@router.post("/shares", response_model=ShareResponse, status_code=status.HTTP_201_CREATED)
def create_share(payload: ShareCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _ensure_owner(db, user.id, payload.target_type, payload.target_id)
    recipient = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not recipient:
        raise HTTPException(status_code=404, detail="User to share with was not found")
    share = Share(
        target_type=payload.target_type,
        target_id=payload.target_id,
        owner_id=user.id,
        shared_with_id=recipient.id,
        role=ShareRole(payload.role),
    )
    db.add(share)
    db.commit()
    db.refresh(share)
    return share
@router.post("/public-link", response_model=PublicLinkResponse, status_code=status.HTTP_201_CREATED)
def create_public_link(payload: PublicLinkCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _ensure_owner(db, user.id, payload.target_type, payload.target_id)
    link = LinkShare(
        target_type=payload.target_type,
        target_id=payload.target_id,
        owner_id=user.id,
        token=token_urlsafe(32),
        role=ShareRole(payload.role),
        expires_at=payload.expires_at,
        password_hash=hash_password(payload.password) if payload.password else None,
    )
    db.add(link)
    db.commit()
    db.refresh(link)
    return PublicLinkResponse(token=link.token, url_path=f"/public/{link.token}", expires_at=link.expires_at)
def _active_link(db: Session, token: str) -> LinkShare:
    link = db.scalar(select(LinkShare).where(LinkShare.token == token))
    if not link:
        raise HTTPException(status_code=404, detail="Public link not found")
    if link.expires_at:
        expires_at = link.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="Public link has expired")
    return link
def _verify_public_link_password(link: LinkShare, password: str | None) -> None:
    if link.password_hash and (not password or not verify_password(password, link.password_hash)):
        raise HTTPException(status_code=403, detail="A valid password is required")
@router.get("/public/{token}")
def read_public_link(
    token: str,
    password: str | None = Query(default=None),
    folder_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    link = _active_link(db, token)
    _verify_public_link_password(link, password)
    if link.target_type == "file":
        target = db.get(File, link.target_id)
        if not target or target.is_trashed:
            raise HTTPException(
                status_code=404,
                detail="Shared item not found",
            )
        return {
            "target_type": "file",
            "target_id": target.id,
            "name": target.name,
            "role": link.role,
            "download_url": f"/public/{token}/download",
        }
    target = db.get(Folder, link.target_id)
    if not target or target.is_trashed:
        raise HTTPException(
            status_code=404,
            detail="Shared item not found",
        )
    # The initial request opens the root shared folder.
    current_folder_id = target.id if folder_id is None else folder_id
    # Verify that the requested folder is inside the shared folder.
    current = db.get(Folder, current_folder_id)
    while current and current.id != target.id:
        current = (
            db.get(Folder, current.parent_id)
            if current.parent_id is not None
            else None
        )
    if not current:
        raise HTTPException(
            status_code=403,
            detail="This folder is outside the shared folder",
        )
    current_folder = db.get(Folder, current_folder_id)
    folders = db.scalars(
        select(Folder).where(
            Folder.parent_id == current_folder_id,
            Folder.owner_id == link.owner_id,
            Folder.is_trashed.is_(False),
        ).order_by(Folder.name)
    ).all()
    files = db.scalars(
        select(File).where(
            File.folder_id == current_folder_id,
            File.owner_id == link.owner_id,
            File.is_trashed.is_(False),
        ).order_by(File.name)
    ).all()
    contents = [
        {
            "id": folder.id,
            "name": folder.name,
            "target_type": "folder",
        }
        for folder in folders
    ]
    contents.extend(
        {
            "id": file.id,
            "name": file.name,
            "target_type": "file",
            "size_bytes": file.size_bytes,
            "content_type": file.content_type,
            "download_url": f"/public/{token}/download/{file.id}",
        }
        for file in files
    )
    return {
        "target_type": "folder",
        "target_id": target.id,
        "name": target.name,
        "role": link.role,
        "current_folder_id": current_folder.id,
        "current_folder_name": current_folder.name,
        "parent_folder_id": (
            current_folder.parent_id
            if current_folder.id != target.id
            else None
        ),
        "contents": contents,
    }
@router.get("/public/{token}/download")
def download_public_file(token: str, password: str | None = Query(default=None), db: Session = Depends(get_db)):
    link = _active_link(db, token)
    _verify_public_link_password(link, password)
    if link.target_type != "file":
        raise HTTPException(status_code=400, detail="Only files can be downloaded")
    file = db.get(File, link.target_id)
    if not file or file.is_trashed:
        raise HTTPException(status_code=404, detail="Shared file not found")
    path = Path(file.storage_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file is missing")
    return DownloadResponse(path, media_type=file.content_type, filename=file.name)
@router.get("/public/{token}/download/{file_id}")
def download_file_from_public_folder(
    token: str,
    file_id: int,
    password: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    link = _active_link(db, token)
    _verify_public_link_password(link, password)
    if link.target_type != "folder":
        raise HTTPException(
            status_code=400,
            detail="This link does not share a folder",
        )
    shared_folder = db.get(Folder, link.target_id)
    if not shared_folder or shared_folder.is_trashed:
        raise HTTPException(
            status_code=404,
            detail="Shared folder not found",
        )
    file = db.get(File, file_id)
    if (
        not file
        or file.is_trashed
        or file.owner_id != link.owner_id
        or file.folder_id is None
    ):
        raise HTTPException(
            status_code=404,
            detail="Shared file not found",
        )
    # Confirm the file's parent folder is inside the shared folder.
    current = db.get(Folder, file.folder_id)
    while current and current.id != shared_folder.id:
        current = (
            db.get(Folder, current.parent_id)
            if current.parent_id is not None
            else None
        )
    if not current:
        raise HTTPException(
            status_code=403,
            detail="This file is outside the shared folder",
        )
    path = Path(file.storage_path)
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail="Stored file is missing",
        )
    return DownloadResponse(
        path,
        media_type=file.content_type,
        filename=file.name,
    )