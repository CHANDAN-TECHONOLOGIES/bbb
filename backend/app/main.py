from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

import logging

from app.api import auth, business, company, payments, people, qr, uploads
from app.core.config import cors_origin_list, get_settings

settings = get_settings()
logging.basicConfig(level=settings.log_level.upper())

app = FastAPI(title=settings.app_name, version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origin_list(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With"],
)

app.include_router(auth.router)
app.include_router(company.router)
app.include_router(business.router)
app.include_router(people.router)
app.include_router(payments.router)
app.include_router(uploads.router)
app.include_router(qr.router)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Baseline security headers for every API response."""
    resp: Response = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    resp.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "public, max-age=3600"
    return resp


# Serve uploaded files locally (replace with object storage/CDN in production;
# serverless filesystems are read-only so the mount is skipped when absent).
from pathlib import Path
_upload_dir = Path(__file__).resolve().parents[1] / "uploads"
try:
    _upload_dir.mkdir(exist_ok=True)
except OSError:
    pass
if _upload_dir.exists():
    app.mount("/uploads", StaticFiles(directory=str(_upload_dir)), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok", "app": settings.app_name}
