"""Company (platform admin) API: businesses, categories, plans,
employees, payments overview, analytics."""
import json
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.core.enums import AccountStatus, BusinessStatus, UserType
from app.core.security import hash_password
from app.models.models import (
    AuditLog, Booking, Business, BusinessCategory, CatalogItem, DineTable, Favorite,
    Invoice, Notification, Order, Payment, QRCode, RefreshToken, Review, Subscription,
    SubscriptionPlan, User,
)
from app.schemas.auth import UserOut
from app.schemas.business import (
    BusinessDeleteIn, BusinessStatusIn, CategoryIn, CategoryOut, CompanyEmployeeCreateIn,
    DemoDataDeleteIn, PlanIn, PlanOut,
)
from app.services.billing import settle_paid_payment
from app.services.identity import ensure_phone_available
from app.services.permissions import COMPANY_MODULES, employee_modules

router = APIRouter(prefix="/api/company", tags=["company"])


# ---------- Categories ----------
@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return db.query(BusinessCategory).all()


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(payload: CategoryIn, db: Session = Depends(get_db),
                    admin: User = Depends(require_super_admin)):
    if db.query(BusinessCategory).filter(BusinessCategory.slug == payload.slug).first():
        raise HTTPException(409, "Slug already exists")
    cat = BusinessCategory(**payload.model_dump())
    db.add(cat); db.commit(); db.refresh(cat)
    return cat


@router.put("/categories/{cid}", response_model=CategoryOut)
def update_category(cid: str, payload: CategoryIn, db: Session = Depends(get_db),
                    admin: User = Depends(require_super_admin)):
    cat = db.get(BusinessCategory, cid)
    if not cat:
        raise HTTPException(404, "Category not found")
    for k, v in payload.model_dump().items():
        setattr(cat, k, v)
    db.commit(); db.refresh(cat)
    return cat


@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: str, db: Session = Depends(get_db),
                    admin: User = Depends(require_super_admin)):
    cat = db.get(BusinessCategory, cid)
    if not cat:
        raise HTTPException(404, "Category not found")
    db.delete(cat); db.commit()


# ---------- Plans ----------
@router.get("/plans", response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db)):
    return db.query(SubscriptionPlan).all()


@router.post("/plans", response_model=PlanOut, status_code=201)
def create_plan(payload: PlanIn, db: Session = Depends(get_db),
                admin: User = Depends(require_super_admin)):
    if db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == payload.slug).first():
        raise HTTPException(409, "Slug already exists")
    plan = SubscriptionPlan(**payload.model_dump())
    db.add(plan); db.commit(); db.refresh(plan)
    return plan


@router.put("/plans/{pid}", response_model=PlanOut)
def update_plan(pid: str, payload: PlanIn, db: Session = Depends(get_db),
                admin: User = Depends(require_super_admin)):
    plan = db.get(SubscriptionPlan, pid)
    if not plan:
        raise HTTPException(404, "Plan not found")
    for k, v in payload.model_dump().items():
        setattr(plan, k, v)
    db.commit(); db.refresh(plan)
    return plan


# ---------- Businesses ----------
@router.get("/businesses")
def list_businesses(status_filter: str | None = None, db: Session = Depends(get_db),
                    admin: User = Depends(require_super_admin)):
    q = db.query(Business)
    if status_filter:
        q = q.filter(Business.status == status_filter)
    rows = q.order_by(Business.created_at.desc()).all()
    order_counts = dict(db.query(Order.business_id, func.count(Order.id)).group_by(Order.business_id).all())
    booking_counts = dict(db.query(Booking.business_id, func.count(Booking.id)).group_by(Booking.business_id).all())
    member_counts = dict(db.query(User.business_id, func.count(User.id)).filter(
        User.business_id.is_not(None),
        User.user_type.in_([UserType.BUSINESS_OWNER, UserType.BUSINESS_EMPLOYEE]),
    ).group_by(User.business_id).all())
    return [
        {
            "id": b.id, "name": b.name, "slug": b.slug, "status": b.status.value,
            "is_verified": b.is_verified, "city": b.city,
            "category": b.category.name if b.category else None,
            "owner_email": b.owner.email if b.owner else None,
            "member_count": int(member_counts.get(b.id, 0) or 0),
            "order_count": int(order_counts.get(b.id, 0) or 0),
            "booking_count": int(booking_counts.get(b.id, 0) or 0),
            "created_at": b.created_at.isoformat(),
        }
        for b in rows
    ]


def _delete_business(db: Session, business_id: str, actor_id: str | None = None) -> dict:
    """Hard-delete a business and all business-owned operational data.

    Member/owner accounts are deactivated instead of deleted so historical
    payments by those users on other businesses remain intact. Refresh tokens
    are removed so deactivated accounts cannot keep mobile sessions alive.
    """
    b = db.get(Business, business_id)
    if not b:
        return {"id": business_id, "deleted": False, "reason": "not_found"}

    business_name, business_slug = b.name, b.slug
    member_ids = {u.id for u in db.query(User).filter(User.business_id == b.id).all()}
    member_ids.add(b.owner_id)
    member_id_list = list(member_ids)
    payment_ids = [
        p.id for p in db.query(Payment).filter(Payment.business_id == b.id).all()
    ]

    counts = {"orders": 0, "bookings": 0, "payments": 0, "catalog_items": 0,
              "dine_tables": 0, "reviews": 0, "qr_codes": 0, "members": 0}

    if payment_ids:
        db.query(Invoice).filter(Invoice.payment_id.in_(payment_ids)).delete(synchronize_session=False)

    counts["orders"] = db.query(Order).filter(Order.business_id == b.id).delete(synchronize_session=False)
    counts["bookings"] = db.query(Booking).filter(Booking.business_id == b.id).delete(synchronize_session=False)
    counts["reviews"] = db.query(Review).filter(Review.business_id == b.id).delete(synchronize_session=False)
    db.query(Favorite).filter(Favorite.business_id == b.id).delete(synchronize_session=False)
    db.query(Notification).filter(
        (Notification.business_id == b.id) | (Notification.user_id.in_(member_id_list))
    ).delete(synchronize_session=False)
    counts["qr_codes"] = db.query(QRCode).filter(QRCode.business_id == b.id).delete(synchronize_session=False)
    counts["catalog_items"] = db.query(CatalogItem).filter(CatalogItem.business_id == b.id).delete(synchronize_session=False)
    counts["dine_tables"] = db.query(DineTable).filter(DineTable.business_id == b.id).delete(synchronize_session=False)
    db.query(Subscription).filter(Subscription.business_id == b.id).delete(synchronize_session=False)
    counts["payments"] = db.query(Payment).filter(Payment.business_id == b.id).delete(synchronize_session=False)

    members = db.query(User).filter(User.id.in_(member_id_list)).all()
    counts["members"] = len(members)
    for member in members:
        member.business_id = None
        member.status = AccountStatus.REJECTED
    db.query(RefreshToken).filter(RefreshToken.user_id.in_(member_id_list)).delete(synchronize_session=False)

    db.add(AuditLog(
        actor_id=actor_id,
        action="business.deleted",
        entity_type="business",
        entity_id=b.id,
        details_json=json.dumps({"name": business_name, "slug": business_slug, **counts}),
    ))
    db.delete(b)
    db.flush()
    return {"id": business_id, "deleted": True, "name": business_name,
            "slug": business_slug, **counts}


@router.post("/businesses/delete")
def delete_businesses(payload: BusinessDeleteIn, db: Session = Depends(get_db),
                      admin: User = Depends(require_super_admin)):
    deleted: list[dict] = []
    skipped: list[dict] = []
    seen: set[str] = set()
    for business_id in payload.ids:
        if business_id in seen:
            continue
        seen.add(business_id)
        if not db.get(Business, business_id):
            skipped.append({"id": business_id, "reason": "not_found"})
            continue
        try:
            result = _delete_business(db, business_id, actor_id=admin.id)
            db.commit()
            deleted.append(result)
        except Exception:
            db.rollback()
            skipped.append({"id": business_id, "reason": "delete_failed"})
    return {"deleted_count": len(deleted), "deleted": deleted, "skipped": skipped}


# ---------- Demo / seeded data purge ----------
def _demo_rows(db: Session):
    businesses = db.query(Business).filter(Business.is_demo.is_(True)).all()
    users = db.query(User).filter(User.is_demo.is_(True)).all()
    return businesses, users


def _demo_preview(db: Session) -> dict:
    businesses, users = _demo_rows(db)
    biz_ids = [b.id for b in businesses]
    user_ids = [u.id for u in users]

    def count(model, *conditions):
        q = db.query(func.count(model.id))
        for cond in conditions:
            q = q.filter(cond)
        return int(q.scalar() or 0)

    counts = {
        "orders": count(Order, or_(Order.business_id.in_(biz_ids), Order.customer_id.in_(user_ids))),
        "bookings": count(Booking, or_(Booking.business_id.in_(biz_ids), Booking.customer_id.in_(user_ids))),
        "reviews": count(Review, or_(Review.business_id.in_(biz_ids), Review.customer_id.in_(user_ids))),
        "favorites": count(Favorite, or_(Favorite.business_id.in_(biz_ids), Favorite.user_id.in_(user_ids))),
        "notifications": count(Notification, or_(Notification.business_id.in_(biz_ids), Notification.user_id.in_(user_ids))),
        "payments": count(Payment, or_(Payment.business_id.in_(biz_ids), Payment.payer_user_id.in_(user_ids))),
        "catalog_items": count(CatalogItem, CatalogItem.business_id.in_(biz_ids)),
        "dine_tables": count(DineTable, DineTable.business_id.in_(biz_ids)),
        "qr_codes": count(QRCode, QRCode.business_id.in_(biz_ids)),
        "refresh_tokens": count(RefreshToken, RefreshToken.user_id.in_(user_ids)),
    }
    return {
        "businesses": [{"id": b.id, "name": b.name, "slug": b.slug, "status": b.status.value} for b in businesses],
        "users": [{"id": u.id, "email": u.email, "full_name": u.full_name,
                   "user_type": u.user_type.value, "status": u.status.value} for u in users],
        "counts": counts,
    }


def _delete_demo_data(db: Session, actor_id: str | None = None) -> dict:
    """Permanently remove every row flagged as seeded/demo data.

    Demo businesses go through the same cascade as manual deletion. Demo user
    accounts are hard-deleted (unlike manual business deletion, which only
    deactivates members) because they exist purely as sample identities.
    """
    businesses, users = _demo_rows(db)
    user_ids = [u.id for u in users]

    deleted_businesses = [
        _delete_business(db, b.id, actor_id=actor_id) for b in businesses
    ]

    candidates = db.query(User).filter(User.id.in_(user_ids)).all() if user_ids else []
    delete_ids: list[str] = []
    skipped_users: list[dict] = []
    for u in candidates:
        if u.is_super_admin or u.user_type in (UserType.COMPANY_ADMIN, UserType.COMPANY_EMPLOYEE):
            skipped_users.append({"id": u.id, "email": u.email, "reason": "protected_account"})
            continue
        owned = db.query(Business).filter(Business.owner_id == u.id).first()
        if owned:
            skipped_users.append({"id": u.id, "email": u.email,
                                  "reason": "owns_business", "business_id": owned.id})
            continue
        delete_ids.append(u.id)

    if delete_ids:
        payment_ids = [
            p.id for p in db.query(Payment).filter(Payment.payer_user_id.in_(delete_ids)).all()
        ]
        if payment_ids:
            db.query(Invoice).filter(Invoice.payment_id.in_(payment_ids)).delete(synchronize_session=False)
        db.query(Order).filter(Order.customer_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(Booking).filter(Booking.customer_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(Review).filter(Review.customer_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(Favorite).filter(Favorite.user_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(Notification).filter(Notification.user_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(RefreshToken).filter(RefreshToken.user_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(Payment).filter(Payment.payer_user_id.in_(delete_ids)).delete(synchronize_session=False)
        db.query(User).filter(User.id.in_(delete_ids)).delete(synchronize_session=False)

    db.add(AuditLog(
        actor_id=actor_id,
        action="demo_data.deleted",
        entity_type="demo_data",
        details_json=json.dumps({
            "businesses": len(deleted_businesses),
            "users": len(delete_ids),
            "skipped_users": len(skipped_users),
        }),
    ))
    return {
        "deleted_businesses": len(deleted_businesses),
        "deleted_users": len(delete_ids),
        "skipped_users": skipped_users,
        "businesses": [{"id": r.get("id"), "name": r.get("name"), "slug": r.get("slug")}
                       for r in deleted_businesses if r.get("deleted")],
    }


@router.get("/demo-data")
def demo_data_preview(db: Session = Depends(get_db),
                      admin: User = Depends(require_super_admin)):
    return _demo_preview(db)


@router.post("/demo-data/delete")
def delete_demo_data(payload: DemoDataDeleteIn, db: Session = Depends(get_db),
                     admin: User = Depends(require_super_admin)):
    result = _delete_demo_data(db, actor_id=admin.id)
    db.commit()
    return result


@router.patch("/businesses/{bid}/status")
def set_business_status(bid: str, payload: BusinessStatusIn,
                        db: Session = Depends(get_db), admin: User = Depends(require_super_admin)):
    b = db.get(Business, bid)
    if not b:
        raise HTTPException(404, "Business not found")
    b.status = BusinessStatus(payload.status)
    if payload.is_verified is not None:
        b.is_verified = payload.is_verified
    # Keep the owner's account status in sync with business approval
    owner = db.get(User, b.owner_id)
    if owner and payload.status == "active":
        owner.status = AccountStatus.ACTIVE
    elif owner and payload.status in ("rejected", "suspended"):
        owner.status = AccountStatus(payload.status)
    db.commit()
    return {"ok": True, "status": b.status.value}


# ---------- Company employees ----------
@router.get("/employees", response_model=list[UserOut])
def list_company_employees(db: Session = Depends(get_db),
                           admin: User = Depends(require_super_admin)):
    return db.query(User).filter(User.user_type == UserType.COMPANY_EMPLOYEE).all()


@router.post("/employees", response_model=UserOut, status_code=201)
def create_company_employee(payload: CompanyEmployeeCreateIn,
                            db: Session = Depends(get_db),
                            admin: User = Depends(require_super_admin)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "Email already registered")
    phone = ensure_phone_available(db, payload.phone)
    role = f"{payload.department}:{payload.modules}" if payload.modules else payload.department
    user = User(
        email=email, hashed_password=hash_password(payload.password),
        full_name=payload.full_name, phone=phone,
        user_type=UserType.COMPANY_EMPLOYEE, role=role,
        status=AccountStatus.ACTIVE,
    )
    db.add(user); db.commit(); db.refresh(user)
    return user


@router.patch("/employees/{uid}", response_model=UserOut)
def update_company_employee(uid: str, payload: dict, db: Session = Depends(get_db),
                            admin: User = Depends(require_super_admin)):
    user = db.get(User, uid)
    if not user or user.user_type != UserType.COMPANY_EMPLOYEE:
        raise HTTPException(404, "Employee not found")
    if "status" in payload:
        user.status = AccountStatus(payload["status"])
    if "role" in payload:
        user.role = payload["role"]
    if "modules" in payload:
        dept = user.role.split(":", 1)[0] if ":" in user.role else user.role
        user.role = f"{dept}:{payload['modules']}"
    db.commit(); db.refresh(user)
    return user


@router.delete("/employees/{uid}", status_code=204)
def delete_company_employee(uid: str, db: Session = Depends(get_db),
                            admin: User = Depends(require_super_admin)):
    user = db.get(User, uid)
    if not user or user.user_type != UserType.COMPANY_EMPLOYEE:
        raise HTTPException(404, "Employee not found")
    db.query(RefreshToken).filter(RefreshToken.user_id == uid).delete(synchronize_session=False)
    db.delete(user); db.commit()


@router.get("/modules")
def company_modules():
    return {"modules": sorted(COMPANY_MODULES)}


# ---------- Payments / Invoices / Stats ----------
@router.get("/payments")
def list_payments(business_id: str | None = None, db: Session = Depends(get_db),
                  admin: User = Depends(require_super_admin)):
    q = db.query(Payment)
    if business_id:
        q = q.filter(Payment.business_id == business_id)
    return [
        {
            "id": p.id, "kind": p.kind, "amount": p.amount, "currency": p.currency,
            "status": p.status, "description": p.description,
            "business_id": p.business_id, "created_at": p.created_at.isoformat(),
        }
        for p in q.order_by(Payment.created_at.desc()).limit(500).all()
    ]


@router.get("/subscription-payments")
def subscription_payments(db: Session = Depends(get_db),
                          admin: User = Depends(require_super_admin)):
    """UPI/Razorpay subscription payments awaiting or completed, with payer
    and business context so the company can confirm direct-UPI receipts."""
    rows = (
        db.query(Payment)
        .filter(Payment.kind == "subscription")
        .order_by(Payment.created_at.desc())
        .limit(300)
        .all()
    )
    biz_ids = {p.business_id for p in rows if p.business_id}
    user_ids = {p.payer_user_id for p in rows if p.payer_user_id}
    biz_names = {b.id: b.name for b in db.query(Business).filter(Business.id.in_(biz_ids)).all()} if biz_ids else {}
    users = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()} if user_ids else {}
    out = []
    for p in rows:
        meta = {}
        try:
            meta = json.loads(p.metadata_json or "{}")
        except Exception:  # noqa: BLE001
            pass
        payer = users.get(p.payer_user_id or "")
        out.append({
            "id": p.id, "amount": p.amount, "currency": p.currency,
            "status": p.status, "method": meta.get("method") or "razorpay",
            "description": p.description, "business_id": p.business_id,
            "business_name": biz_names.get(p.business_id or ""),
            "payer_email": payer.email if payer else None,
            "payer_name": payer.full_name if payer else None,
            "reference": meta.get("subscription_id"),
            "created_at": p.created_at.isoformat(),
        })
    return out


@router.post("/subscription-payments/{pid}/confirm")
def confirm_subscription_payment(pid: str, db: Session = Depends(get_db),
                                 admin: User = Depends(require_super_admin)):
    """Confirm a direct-UPI subscription payment was received: mark paid,
    issue invoice and activate/extend the subscription."""
    payment = db.get(Payment, pid)
    if not payment or payment.kind != "subscription":
        raise HTTPException(404, "Subscription payment not found")
    if payment.status == "paid":
        return {"ok": True, "status": "paid", "duplicate": True}
    if payment.status not in ("created", "claimed"):
        raise HTTPException(409, f"Payment cannot be confirmed (status: {payment.status})")
    settle_paid_payment(db, payment)
    if payment.payer_user_id:
        db.add(Notification(
            user_id=payment.payer_user_id, kind="payment", business_id=payment.business_id,
            title="Subscription payment confirmed",
            body=f"Your subscription payment of ₹{payment.amount} was confirmed.",
        ))
    db.commit(); db.refresh(payment)
    return {"ok": True, "status": "paid", "payment_id": payment.id}


@router.post("/subscription-payments/{pid}/reject")
def reject_subscription_payment(pid: str, db: Session = Depends(get_db),
                                admin: User = Depends(require_super_admin)):
    payment = db.get(Payment, pid)
    if not payment or payment.kind != "subscription":
        raise HTTPException(404, "Subscription payment not found")
    if payment.status == "paid":
        raise HTTPException(409, "Paid payments cannot be rejected")
    payment.status = "failed"
    db.commit()
    return {"ok": True, "status": "failed", "payment_id": payment.id}


@router.get("/invoices")
def list_invoices(db: Session = Depends(get_db), admin: User = Depends(require_super_admin)):
    rows = db.query(Invoice).order_by(Invoice.created_at.desc()).limit(500).all()
    return [{
        "id": inv.id, "number": inv.number, "payment_id": inv.payment_id,
        "amount": inv.amount, "status": inv.status, "created_at": inv.created_at.isoformat(),
    } for inv in rows]


@router.get("/stats")
def platform_stats(db: Session = Depends(get_db), admin: User = Depends(require_super_admin)):
    now = datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return {
        "total_businesses": db.query(func.count(Business.id)).scalar(),
        "active_businesses": db.query(func.count(Business.id)).filter(Business.status == BusinessStatus.ACTIVE).scalar(),
        "pending_businesses": db.query(func.count(Business.id)).filter(Business.status == BusinessStatus.PENDING).scalar(),
        "total_customers": db.query(func.count(User.id)).filter(User.user_type == UserType.PERSON).scalar(),
        "total_employees": db.query(func.count(User.id)).filter(User.user_type.in_([UserType.COMPANY_EMPLOYEE, UserType.BUSINESS_EMPLOYEE])).scalar(),
        "total_revenue": db.query(func.coalesce(func.sum(Payment.amount), 0)).filter(Payment.status == "paid", Payment.kind == "subscription").scalar(),
        "revenue_this_month": db.query(func.coalesce(func.sum(Payment.amount), 0)).filter(Payment.status == "paid", Payment.kind == "subscription", Payment.created_at >= month_start).scalar(),
        "active_subscriptions": db.query(func.count(Subscription.id)).filter(Subscription.status.in_(["trialing", "active"])).scalar(),
        "total_orders": db.query(func.count(Order.id)).scalar(),
        "total_bookings": db.query(func.count(Booking.id)).scalar(),
        "total_qr_scans_placeholder": 0,
        "total_reviews": db.query(func.count(Review.id)).scalar(),
    }


@router.get("/reports/revenue")
def revenue_report(days: int = 30, db: Session = Depends(get_db),
                   admin: User = Depends(require_super_admin)):
    since = datetime.utcnow() - timedelta(days=days)
    rows = (
        db.query(func.date(Payment.created_at), func.sum(Payment.amount))
        .filter(Payment.status == "paid", Payment.created_at >= since)
        .group_by(func.date(Payment.created_at)).all()
    )
    return {"series": [{"date": str(d), "amount": float(a or 0)} for d, a in rows]}
