"""QR code generation (PNG) + public base URL detection.
QR images always encode {BASE}/qr/{code}; the frontend /qr/:code route
resolves the target (business, table, product…) server-side."""
import io
import socket

import segno
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session
from fastapi import Depends

from app.core.config import get_settings
from app.core.database import get_db
from app.models.models import QRCode

router = APIRouter(prefix="/api/qr", tags=["qr"])
settings = get_settings()


def lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:  # noqa: BLE001
        return "127.0.0.1"


def public_base() -> str:
    """Base URL encoded inside QR codes. PUBLIC_BASE_URL wins; otherwise the
    frontend URL — for phone scanning set PUBLIC_BASE_URL to your LAN IP."""
    return (settings.public_base_url or settings.frontend_url).rstrip("/")


@router.get("/info")
def qr_info():
    ip = lan_ip()
    return {
        "encoded_base_url": public_base(),
        "lan_ip": ip,
        # Suggested URL phones on the same Wi-Fi can use (Vite dev port)
        "lan_frontend_url": f"http://{ip}:5173",
        "hint": "Set PUBLIC_BASE_URL in backend/.env to your LAN URL for phone scanning",
    }


@router.get("/upi.png")
def upi_qr_png(vpa: str, pn: str = "", am: float = 0, tn: str = "", scale: int = 8):
    """QR encoding a upi://pay intent — customer scans with any UPI app."""
    from urllib.parse import quote
    uri = f"upi://pay?pa={quote(vpa)}&pn={quote(pn)}&am={am:.2f}&cu=INR&tn={quote(tn)}"
    q = segno.make(uri, error="m")
    buf = io.BytesIO()
    q.save(buf, kind="png", scale=max(2, min(scale, 20)), border=2)
    buf.seek(0)
    return Response(buf.read(), media_type="image/png",
                    headers={"Cache-Control": "no-store"})


@router.get("/{code}.png")
def qr_png(code: str, scale: int = 8, border: int = 2,
           db: Session = Depends(get_db)):
    qr = db.query(QRCode).filter(QRCode.code == code).first()
    if not qr or not qr.is_active:
        raise HTTPException(404, "QR code not found")
    url = f"{public_base()}/qr/{code}"
    q = segno.make(url, error="m")
    buf = io.BytesIO()
    q.save(buf, kind="png", scale=max(2, min(scale, 20)), border=max(0, min(border, 8)))
    buf.seek(0)
    return Response(buf.read(), media_type="image/png",
                    headers={"Cache-Control": "public, max-age=3600"})


@router.get("/business/{slug}.png")
def business_qr_png(slug: str, scale: int = 8):
    """Generic business QR (no DB row needed) — encodes the public page."""
    q = segno.make(f"{public_base()}/business/{slug}", error="m")
    buf = io.BytesIO()
    q.save(buf, kind="png", scale=max(2, min(scale, 20)), border=2)
    buf.seek(0)
    return Response(buf.read(), media_type="image/png")
