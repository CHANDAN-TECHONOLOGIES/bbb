from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.enums import UserType
from app.core.security import decode_token
from app.models.models import User

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    payload = decode_token(creds.credentials)
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    user = db.get(User, payload["sub"])
    # Pending accounts can authenticate (e.g. business awaiting approval);
    # only suspended/rejected are locked out.
    if not user or user.status.value in ("suspended", "rejected"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account inactive")
    return user


def require_user_types(*types: UserType):
    def dep(user: User = Depends(get_current_user)) -> User:
        if user.user_type not in types and not user.is_super_admin:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user
    return dep


def require_super_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_super_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Super admin only")
    return user


def require_business_access(user: User = Depends(get_current_user)) -> User:
    """Ensures a business-scoped user has an active business."""
    if user.business_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No business associated")
    return user
