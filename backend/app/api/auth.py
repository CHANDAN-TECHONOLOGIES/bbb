import time
from collections import defaultdict, deque
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.enums import AccountStatus, UserType
from app.core.security import hash_password, hash_refresh_token, verify_password
from app.models.models import RefreshToken, User
from app.schemas.auth import (
    ChangePasswordIn, LoginIn, LogoutIn, MeOut, RefreshIn, RegisterIn, TokenOut,
    UpdateMeIn,
)
from app.services.identity import ensure_phone_available, find_user_by_phone
from app.services.tokens import issue_token_pair

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Portal -> allowed user types. Company accounts can never sign into the
# customer or business portals and vice versa.
PORTAL_TYPES: dict[str, set[UserType]] = {
    "admin": {UserType.COMPANY_ADMIN, UserType.COMPANY_EMPLOYEE},
    "business": {UserType.BUSINESS_OWNER, UserType.BUSINESS_EMPLOYEE},
    "customer": {UserType.PERSON},
}

# Simple in-memory rate limit for FAILED login attempts: 20 tries / 5 min / IP.
# Successful logins reset the counter.
_attempts: dict[str, deque] = defaultdict(deque)
RATE_LIMIT = 20
RATE_WINDOW = 300


def _rate_limited(request: Request) -> bool:
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    q = _attempts[ip]
    while q and now - q[0] > RATE_WINDOW:
        q.popleft()
    return len(q) >= RATE_LIMIT


def _record_failure(request: Request):
    ip = request.client.host if request.client else "unknown"
    _attempts[ip].append(time.time())


def _reset(request: Request):
    ip = request.client.host if request.client else "unknown"
    _attempts.pop(ip, None)


@router.post("/register", response_model=TokenOut, status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    phone = ensure_phone_available(db, payload.phone)

    # Public self-registration is only allowed for people (customers) and
    # business owners; company accounts are created by super admin.
    if payload.user_type in (UserType.COMPANY_ADMIN, UserType.COMPANY_EMPLOYEE):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Company accounts must be created by an administrator")

    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=phone,
        user_type=payload.user_type,
        status=AccountStatus.ACTIVE if payload.user_type == UserType.PERSON else AccountStatus.PENDING,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return issue_token_pair(db, user)


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)):
    if _rate_limited(request):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                            "Too many failed login attempts. Try again in a few minutes.")
    identifier = payload.email.strip()
    if "@" in identifier:
        user = db.query(User).filter(User.email == identifier.lower()).first()
    else:
        user = find_user_by_phone(db, identifier)
    if not user or not verify_password(payload.password, user.hashed_password):
        _record_failure(request)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid credentials")
    if user.status in (AccountStatus.SUSPENDED, AccountStatus.REJECTED):
        _record_failure(request)
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Account is {user.status.value}. Contact support.")
    if payload.portal and payload.portal in PORTAL_TYPES:
        allowed = PORTAL_TYPES[payload.portal]
        if user.user_type not in allowed:
            _record_failure(request)
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "This account belongs to a different portal. Use the correct sign-in page.")
    _reset(request)
    return issue_token_pair(db, user)


def _refresh_record(db: Session, token: str) -> RefreshToken | None:
    return db.query(RefreshToken).filter(
        RefreshToken.token_hash == hash_refresh_token(token)).first()


@router.post("/refresh", response_model=TokenOut)
def refresh(payload: RefreshIn, db: Session = Depends(get_db)):
    record = _refresh_record(db, payload.refresh_token)
    if not record:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")
    if record.revoked_at:
        # Reuse of a rotated token is treated as theft: kill the whole session family.
        db.query(RefreshToken).filter(
            RefreshToken.user_id == record.user_id,
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": datetime.utcnow()})
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired. Please sign in again.")
    if record.expires_at < datetime.utcnow():
        record.revoked_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired. Please sign in again.")
    user = db.get(User, record.user_id)
    if not user or user.status in (AccountStatus.SUSPENDED, AccountStatus.REJECTED):
        record.revoked_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is not active")
    record.revoked_at = datetime.utcnow()  # rotate: old token cannot be reused
    return issue_token_pair(db, user)


@router.post("/logout", status_code=204)
def logout(payload: LogoutIn, db: Session = Depends(get_db)):
    if payload.refresh_token:
        record = _refresh_record(db, payload.refresh_token)
        if record and not record.revoked_at:
            record.revoked_at = datetime.utcnow()
            db.commit()


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=MeOut)
def update_me(payload: UpdateMeIn, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip() or user.full_name
    if payload.phone is not None:
        user.phone = (
            ensure_phone_available(db, payload.phone, exclude_user_id=user.id)
            if payload.phone.strip() else None
        )
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password", status_code=204)
def change_password(payload: ChangePasswordIn,
                    user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    if payload.new_password == payload.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "New password must be different")
    user.hashed_password = hash_password(payload.new_password)
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked_at.is_(None),
    ).update({"revoked_at": datetime.utcnow()})
    db.commit()
