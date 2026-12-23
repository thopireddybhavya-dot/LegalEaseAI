"""Secure file upload validation and path-traversal confinement helpers."""

from __future__ import annotations

import os
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config.settings import get_settings

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "image/png",
    "image/jpeg",
    "image/jpg",
}

EXT_TO_FILETYPE = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".txt": "txt",
    ".png": "png",
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
}


def sanitize_filename(filename: str) -> str:
    base = Path(filename or "document.txt").name
    cleaned = re.sub(r"[^a-zA-Z0-9._\- ]+", "_", base).strip()
    return cleaned[:200] or "document.txt"


def confine_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / filename).resolve()
    if not str(candidate).startswith(str(resolved_base) + os.sep):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file path.",
        )
    return candidate


async def validate_and_save_upload(upload: UploadFile) -> tuple[Path, str, str, str, int]:
    """Validate file type/size and persist under a confined UUID filename."""
    settings = get_settings()
    safe_original = sanitize_filename(upload.filename or "upload.txt")
    ext = Path(safe_original).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Allowed: PDF, DOCX, TXT, PNG, JPEG.",
        )

    mime = (upload.content_type or "application/octet-stream").lower()
    if mime not in ALLOWED_MIME_TYPES and mime != "application/octet-stream":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported MIME type '{mime}'.",
        )

    data = await upload.read()
    size = len(data)
    if size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if size > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.max_upload_size_mb} MB upload limit.",
        )

    stored_name = f"{uuid.uuid4().hex}{ext}"
    dest = confine_path(settings.resolved_upload_dir, stored_name)
    dest.write_bytes(data)

    return dest, safe_original, stored_name, EXT_TO_FILETYPE[ext], size


def safe_delete_file(base_dir: Path, filename: str) -> None:
    try:
        target = confine_path(base_dir, filename)
        if target.exists() and target.is_file():
            target.unlink()
    except Exception:
        pass
