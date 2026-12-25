from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.phones import normalize_phone, phone_candidates
from app.models.models import User


def ensure_phone_available(db: Session, phone: str, *, exclude_user_id: str | None = None) -> str:
    """Return the normalized phone or raise 409 if another account owns it."""
    try:
        normalized = normalize_phone(phone, strict=True)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    if not normalized:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Phone number is required")
    for existing in db.query(User).filter(User.phone.is_not(None)).all():
        if existing.id == exclude_user_id:
            continue
        try:
            if normalize_phone(existing.phone, strict=False) == normalized:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "This phone number is already registered to another account",
                )
        except ValueError:
            continue
    return normalized


def find_user_by_phone(db: Session, phone: str) -> User | None:
    try:
        normalized = normalize_phone(phone, strict=True)
    except ValueError:
        return None
    user = db.query(User).filter(User.phone.in_(phone_candidates(phone))).first()
    if user:
        return user
    for existing in db.query(User).filter(User.phone.is_not(None)).all():
        try:
            if normalize_phone(existing.phone, strict=False) == normalized:
                return existing
        except ValueError:
            continue
    return None
