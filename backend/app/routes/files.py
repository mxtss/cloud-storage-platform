from pathlib import Path

from fastapi import APIRouter, Depends, File as UploadFileParam, HTTPException, UploadFile, status
from fastapi.responses import FileResponse as DownloadResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db import get_db
from app.models import File, Folder, Star, StarTarget, User
from app.schemas.storage import FileResponse, FileUpdate, StarRequest
from app.services.storage import delete_stored_file, get_download_url, save_upload
from app.utils.dependencies import get_current_user


router = APIRouter()


def _file_response(file: File, db: Session, user_id: int) -> FileResponse:
    starred = db.query(Star).filter_by(user_id=user_id, target_type=StarTarget.file, target_id=file.id).first() is not None
    data = FileResponse.model_validate(file)
    data.starred = starred
    return data


def _owned_file(db: Session, file_id: int, user_id: int) -> File:
    file = db.get(File, file_id)
    if not file or file.owner_id != user_id:
        raise HTTPException(status_code=404, detail="File not found")
    return file


@router.get("/storage/usage")
def storage_usage(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    used_bytes = db.query(File).filter_by(owner_id=user.id).with_entities(File.size_bytes).all()
    used = sum(size for (size,) in used_bytes)
    quota = settings.storage_quota_mb * 1024 * 1024
    return {"used_bytes": used, "quota_bytes": quota, "storage_backend": settings.storage_backend}


@router.post("/upload", response_model=FileResponse, status_code=status.HTTP_201_CREATED)
def upload_file(
    upload: UploadFile = UploadFileParam(...),
    folder_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if folder_id:
        folder = db.get(Folder, folder_id)
        if not folder or folder.owner_id != user.id:
            raise HTTPException(status_code=404, detail="Folder not found")
    try:
        storage_path, size = save_upload(user.id, upload)
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    file = File(
        name=Path(upload.filename or "upload.bin").name,
        content_type=upload.content_type,
        size_bytes=size,
        storage_path=storage_path,
        folder_id=folder_id,
        owner_id=user.id,
    )
    db.add(file)
    db.commit()
    db.refresh(file)
    return _file_response(file, db, user.id)


@router.get("/{file_id}", response_model=FileResponse)
def get_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    return _file_response(file, db, user.id)


@router.get("/{file_id}/download")
def download_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    download_url = get_download_url(file.storage_path, file.name, file.content_type)
    if download_url:
        return RedirectResponse(download_url)
    path = Path(file.storage_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file is missing")
    return DownloadResponse(path, media_type=file.content_type, filename=file.name)


@router.patch("/{file_id}", response_model=FileResponse)
def update_file(file_id: int, payload: FileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    if payload.name is not None:
        file.name = payload.name
    if "folder_id" in payload.model_fields_set:
        if payload.folder_id is None:
            file.folder_id = None
        else:
            folder = db.get(Folder, payload.folder_id)
            if not folder or folder.owner_id != user.id:
                raise HTTPException(status_code=404, detail="Folder not found")
            file.folder_id = payload.folder_id
    db.commit()
    db.refresh(file)
    return _file_response(file, db, user.id)


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def trash_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    file.is_trashed = True
    db.commit()


@router.delete("/{file_id}/permanent", status_code=status.HTTP_204_NO_CONTENT)
def permanently_delete_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    delete_stored_file(file.storage_path)
    db.delete(file)
    db.commit()


@router.post("/{file_id}/restore", response_model=FileResponse)
def restore_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    file = _owned_file(db, file_id, user.id)
    file.is_trashed = False
    db.commit()
    db.refresh(file)
    return _file_response(file, db, user.id)


@router.post("/star", status_code=status.HTTP_204_NO_CONTENT)
def star_item(payload: StarRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    target_type = StarTarget(payload.target_type)
    if target_type == StarTarget.file:
        target = db.get(File, payload.target_id)
    else:
        target = db.get(Folder, payload.target_id)
    if not target or target.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Item not found")
    existing = db.query(Star).filter_by(user_id=user.id, target_type=target_type, target_id=payload.target_id).first()
    if not existing:
        db.add(Star(user_id=user.id, target_type=target_type, target_id=payload.target_id))
        db.commit()


@router.delete("/star/{target_type}/{target_id}", status_code=status.HTTP_204_NO_CONTENT)
def unstar_item(target_type: str, target_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if target_type not in {"file", "folder"}:
        raise HTTPException(status_code=400, detail="Invalid target type")
    star = db.query(Star).filter_by(user_id=user.id, target_type=StarTarget(target_type), target_id=target_id).first()
    if star:
        db.delete(star)
        db.commit()

