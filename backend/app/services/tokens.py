from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token, create_refresh_token, hash_refresh_token,
)
from app.models.models import RefreshToken, User
from app.schemas.auth import TokenOut, UserOut


def issue_token_pair(db: Session, user: User) -> TokenOut:
    """Create a fresh access token and rotate in a new refresh token."""
    refresh_token = create_refresh_token()
    db.add(RefreshToken(
        user_id=user.id,
        token_hash=hash_refresh_token(refresh_token),
        expires_at=datetime.utcnow() + timedelta(days=settings.refresh_token_expire_days),
    ))
    db.commit()
    return TokenOut(
        access_token=create_access_token(user.id, user.user_type),
        refresh_token=refresh_token,
        user=UserOut.model_validate(user),
    )
