"""Local file uploads (dev). In production swap for Supabase Storage —
the returned URL contract stays the same."""
import os
import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile

from app.core.deps import get_current_user
from app.models.models import User

router = APIRouter(prefix="/api/uploads", tags=["uploads"])

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
try:
    UPLOAD_DIR.mkdir(exist_ok=True)
except OSError:
    pass  # read-only filesystem (serverless) — uploads disabled below

ALLOWED = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".pdf"}
MAX_BYTES = 5 * 1024 * 1024


@router.post("")
async def upload(file: UploadFile, user: User = Depends(get_current_user)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED:
        raise HTTPException(400, f"File type {ext} not allowed")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(400, "File too large (max 5MB)")
    name = f"{secrets.token_hex(8)}{ext}"
    try:
        (UPLOAD_DIR / name).write_bytes(data)
    except OSError:
        raise HTTPException(503, "File storage unavailable in this environment — configure external object storage")
    return {"url": f"/uploads/{name}", "filename": name, "size": len(data)}
