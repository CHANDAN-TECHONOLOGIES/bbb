from app.models.models import Notification, User
from app.core.database import SessionLocal


def notify(db, user_id: str, kind: str, title: str, body: str | None = None,
           business_id: str | None = None):
    db.add(Notification(user_id=user_id, kind=kind, title=title, body=body, business_id=business_id))
    db.commit()


def notify_business_members(business_id: str, kind: str, title: str, body: str | None = None,
                            roles: list[str] | None = None):
    """Notify owner + employees of a business (optionally filtered by role)."""
    db = SessionLocal()
    try:
        q = db.query(User).filter(User.business_id == business_id, User.status == "active")
        if roles:
            q = q.filter(User.role.in_(roles))
        for u in q.all():
            notify(db, u.id, kind, title, body, business_id)
    finally:
        db.close()
