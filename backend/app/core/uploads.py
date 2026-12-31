from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Tuple
import uuid

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.core.config import settings


ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}

EXT_FOR_FORMAT = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
}


async def validate_and_save_image(file: UploadFile, subfolder: str = "donations") -> Tuple[str, str, str, int]:
    """Validate uploaded image (extension, MIME, size, real image magic bytes) and store safely.

    Returns: (safe_original_name, public_url, content_type, file_size_bytes)
    """
    original_name = Path(file.filename or "image.jpg").name
    ext = Path(original_name).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext or 'none'}'. Allowed: JPG, JPEG, PNG, WEBP.",
        )

    if file.content_type and file.content_type.lower() not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported content type '{file.content_type}'. Allowed: image/jpeg, image/png, image/webp.",
        )

    content = await file.read(settings.max_upload_size_bytes + 1)
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    try:
        with Image.open(BytesIO(content)) as img:
            img.verify()
            detected_format = (img.format or "").upper()
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid or readable image.",
        ) from exc

    if detected_format not in ALLOWED_PIL_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid image format '{detected_format}'. Allowed: JPEG, PNG, WEBP.",
        )

    canonical_ext = EXT_FOR_FORMAT[detected_format]
    canonical_mime = f"image/{detected_format.lower()}"
    if detected_format == "JPEG":
        canonical_mime = "image/jpeg"

    date_prefix = datetime.now(timezone.utc).strftime("%Y%m")
    target_dir = (settings.upload_path / subfolder / date_prefix).resolve()
    upload_root = settings.upload_path.resolve()
    if upload_root not in target_dir.parents and target_dir != upload_root:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid upload path.",
        )

    target_dir.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}{canonical_ext}"
    dest = (target_dir / stored_filename).resolve()
    if target_dir not in dest.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid destination path.",
        )

    dest.write_bytes(content)
    public_url = f"/uploads/{subfolder}/{date_prefix}/{stored_filename}"
    return original_name[:255], public_url, canonical_mime, len(content)


def delete_uploaded_file(public_url: str) -> None:
    if not public_url.startswith("/uploads/"):
        return
    rel = public_url.removeprefix("/uploads/").lstrip("/\\")
    candidate = (settings.upload_path / rel).resolve()
    upload_root = settings.upload_path.resolve()
    if upload_root in candidate.parents and candidate.is_file():
        candidate.unlink(missing_ok=True)
