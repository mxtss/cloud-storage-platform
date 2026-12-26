from botocore.config import Config
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import uuid4

from fastapi import UploadFile

from app.core.config import settings


def _s3_client():
    if not settings.s3_bucket:
        raise RuntimeError("S3_BUCKET must be configured when STORAGE_BACKEND=s3")

    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError("Install boto3 to use S3 storage") from exc

    return boto3.client(
        "s3",
        region_name=settings.s3_region,
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
        ),
    )


def save_upload(owner_id: int, upload: UploadFile) -> tuple[str, int]:
    safe_name = Path(upload.filename or "upload.bin").name
    key = f"{owner_id}/{uuid4().hex}-{safe_name}"
    is_s3 = settings.storage_backend.lower() == "s3"
    temp_path = None
    size = 0
    try:
        with NamedTemporaryFile(delete=False) as temp_file:
            temp_path = Path(temp_file.name)
            while chunk := upload.file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_upload_mb * 1024 * 1024:
                    raise ValueError("File exceeds maximum upload size")
                temp_file.write(chunk)
        if is_s3:
            client = _s3_client()
            extra = {"ContentType": upload.content_type} if upload.content_type else {}
            client.upload_file(str(temp_path), settings.s3_bucket, key, ExtraArgs=extra or None)
            return f"s3://{settings.s3_bucket}/{key}", size

        destination = Path(settings.upload_dir) / str(owner_id) / f"{uuid4().hex}-{safe_name}"
        destination.parent.mkdir(parents=True, exist_ok=True)
        temp_path.replace(destination)
        return str(destination), size
    finally:
        if temp_path:
            temp_path.unlink(missing_ok=True)


def is_remote_storage(storage_path: str) -> bool:
    return storage_path.startswith("s3://")


def delete_stored_file(storage_path: str) -> None:
    if is_remote_storage(storage_path):
        location = storage_path.removeprefix("s3://")
        bucket, _, key = location.partition("/")
        _s3_client().delete_object(Bucket=bucket, Key=key)
        return
    Path(storage_path).unlink(missing_ok=True)


def get_download_url(storage_path: str, filename: str, content_type: str | None) -> str | None:
    if not is_remote_storage(storage_path):
        return None
    location = storage_path.removeprefix("s3://")
    bucket, _, key = location.partition("/")
    params = {"Bucket": bucket, "Key": key, "ResponseContentDisposition": f'attachment; filename="{filename}"'}
    if content_type:
        params["ResponseContentType"] = content_type
    return _s3_client().generate_presigned_url("get_object", Params=params, ExpiresIn=300)
