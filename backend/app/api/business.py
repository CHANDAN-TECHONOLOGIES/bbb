"""Business (customer app) API: registration, owner dashboard,
catalog, orders, bookings, employees, QR codes, subscription."""
import json
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, require_business_access
from app.core.enums import (
    AccountStatus, BusinessStatus, SubscriptionStatus, UserType,
)
from app.core.security import hash_password
from app.models.models import (
    Booking, Business, BusinessCategory, CatalogItem, DineTable, Order,
    QRCode, RefreshToken, Review, Subscription, SubscriptionPlan, User,
)
from app.schemas.auth import TokenOut, UserOut
from app.schemas.business import (
    BookingCreateIn, BookingOut, BusinessRegisterIn, BusinessUpdateIn,
    CatalogItemIn, CatalogItemOut, DineTableIn, DineTableOut, EmployeeCreateIn,
    OrderCreateIn, OrderOut, QRCreateIn, QROut, StatusUpdateIn,
    SubscriptionCheckoutIn,
)
from app.services.identity import ensure_phone_available
from app.services.notify import notify
from app.services.permissions import employee_modules
from app.services.tokens import issue_token_pair

router = APIRouter(prefix="/api/business", tags=["business"])
settings = get_settings()


def _slugify(name: str) -> str:
    base = "".join(c.lower() if c.isalnum() else "-" for c in name).strip("-")
    slug = base
    i = 1
    while True:
        yield_slug = slug if i == 1 else f"{slug}-{i}"
        i += 1
        # caller checks existence
        yield yield_slug


def _unique_slug(db: Session, name: str) -> str:
    base = "".join(c.lower() if c.isalnum() else "-" for c in name).strip("-") or "business"
    slug, i = base, 1
    while db.query(Business).filter(Business.slug == slug).first():
        i += 1
        slug = f"{base}-{i}"
    return slug


def _get_owned_business(db: Session, user: User) -> Business:
    if not user.business_id:
        raise HTTPException(403, "No business associated")
    b = db.get(Business, user.business_id)
    if not b:
        raise HTTPException(404, "Business not found")
    return b


def _is_owner_or_manager(user: User) -> bool:
    return user.user_type == UserType.BUSINESS_OWNER or user.role in ("owner", "manager")


def _user_map(db: Session, user_ids: set[str]) -> dict[str, User]:
    ids = [uid for uid in user_ids if uid]
    if not ids:
        return {}
    return {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}


def _order_out(order: Order, users: dict[str, User]) -> OrderOut:
    out = OrderOut.model_validate(order)
    customer = users.get(order.customer_id)
    if customer:
        out.customer_name = customer.full_name
        out.customer_phone = customer.phone
    return out


def _booking_out(booking: Booking, users: dict[str, User], item_names: dict[str, str]) -> BookingOut:
    out = BookingOut.model_validate(booking)
    customer = users.get(booking.customer_id)
    if customer:
        out.customer_name = customer.full_name
        out.customer_phone = customer.phone
    out.item_name = item_names.get(booking.catalog_item_id or "")
    return out


def _order_response(db: Session, order: Order) -> OrderOut:
    return _order_out(order, _user_map(db, {order.customer_id}))


def _booking_response(db: Session, booking: Booking) -> BookingOut:
    item_ids = {booking.catalog_item_id} if booking.catalog_item_id else set()
    item_names = {
        i.id: i.name for i in db.query(CatalogItem).filter(CatalogItem.id.in_(item_ids)).all()
    } if item_ids else {}
    return _booking_out(booking, _user_map(db, {booking.customer_id}), item_names)


# ---------- Registration ----------
@router.post("/register", response_model=TokenOut, status_code=201)
def register_business(payload: BusinessRegisterIn, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "Email already registered")
    phone = ensure_phone_available(db, payload.phone)
    cat = db.query(BusinessCategory).filter(BusinessCategory.slug == payload.category_slug).first()
    if not cat:
        raise HTTPException(404, "Category not found")

    owner = User(
        email=email, hashed_password=hash_password(payload.password),
        full_name=payload.owner_name, phone=phone,
        user_type=UserType.BUSINESS_OWNER, role="owner",
        status=AccountStatus.PENDING,
    )
    db.add(owner)
    db.flush()

    business = Business(
        owner_id=owner.id, category_id=cat.id,
        name=payload.business_name, slug=_unique_slug(db, payload.business_name),
        status=BusinessStatus.PENDING,
    )
    db.add(business)
    db.flush()

    # Default free trial on the first active plan
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.is_active.is_(True)).order_by(SubscriptionPlan.monthly_price).first()
    now = datetime.utcnow()
    trial_days = plan.trial_days if plan else settings.default_trial_days
    if plan:
        db.add(Subscription(
            business_id=business.id, plan_id=plan.id,
            status=SubscriptionStatus.TRIALING, billing_cycle="monthly",
            current_period_start=now, current_period_end=now + timedelta(days=trial_days),
            trial_ends_at=now + timedelta(days=trial_days),
        ))
    owner.business_id = business.id
    db.commit()
    db.refresh(owner)
    # Owner stays PENDING until super admin approves the business;
    # return token anyway so they can see status page (login will block until active).
    return issue_token_pair(db, owner)


# ---------- Owner dashboard ----------
@router.get("/me")
def my_business(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    data = {
        "id": b.id, "name": b.name, "slug": b.slug, "status": b.status.value,
        "is_verified": b.is_verified, "category_id": b.category_id,
        "category": {"id": b.category.id, "name": b.category.name, "slug": b.category.slug} if b.category else None,
        "owner_id": b.owner_id,
    }
    for f in ("tagline", "description", "logo_url", "cover_url", "phone", "email", "address",
              "city", "state", "country", "latitude", "longitude", "opening_hours", "website_theme"):
        data[f] = getattr(b, f)
    sub = db.query(Subscription).filter(Subscription.business_id == b.id).first()
    if sub:
        data["subscription"] = {
            "id": sub.id, "status": sub.status.value, "billing_cycle": sub.billing_cycle,
            "current_period_end": sub.current_period_end.isoformat(),
            "trial_ends_at": sub.trial_ends_at.isoformat() if sub.trial_ends_at else None,
            "plan": {"id": sub.plan.id, "name": sub.plan.name, "monthly_price": sub.plan.monthly_price,
                     "annual_price": sub.plan.annual_price, "currency": sub.plan.currency} if sub.plan else None,
        }
    return data


@router.put("/me")
def update_business(payload: BusinessUpdateIn, user: User = Depends(require_business_access),
                    db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(b, k, v)
    db.commit()
    return {"ok": True}


@router.get("/dashboard")
def dashboard(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    now = datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    open_statuses = ["placed", "confirmed", "preparing", "ready"]
    return {
        "orders_total": db.query(Order).filter(Order.business_id == b.id).count(),
        "orders_today": db.query(Order).filter(Order.business_id == b.id, Order.created_at >= today_start).count(),
        "orders_month": db.query(Order).filter(Order.business_id == b.id, Order.created_at >= month_start).count(),
        "open_orders": db.query(Order).filter(Order.business_id == b.id, Order.status.in_(open_statuses)).count(),
        "pending_payments": db.query(Order).filter(
            Order.business_id == b.id,
            Order.status == "awaiting_payment",
            Order.payment_claimed.is_(True),
        ).count(),
        "revenue_today": float(db.query(func.coalesce(func.sum(Order.total_amount), 0)).filter(
            Order.business_id == b.id,
            Order.status == "completed",
            Order.created_at >= today_start,
        ).scalar() or 0),
        "bookings_total": db.query(Booking).filter(Booking.business_id == b.id).count(),
        "bookings_today": db.query(Booking).filter(Booking.business_id == b.id, Booking.created_at >= today_start).count(),
        "upcoming_bookings": db.query(Booking).filter(
            Booking.business_id == b.id,
            Booking.status.in_(["pending", "confirmed"]),
            Booking.start_at >= now,
        ).count(),
        "catalog_items": db.query(CatalogItem).filter(CatalogItem.business_id == b.id).count(),
        "low_stock_items": db.query(CatalogItem).filter(
            CatalogItem.business_id == b.id,
            CatalogItem.stock.is_not(None),
            CatalogItem.stock <= 5,
        ).count(),
        "employees": db.query(User).filter(User.business_id == b.id, User.user_type == UserType.BUSINESS_EMPLOYEE).count(),
        "reviews_avg": None,
        "qr_codes": db.query(QRCode).filter(QRCode.business_id == b.id).count(),
    }


# ---------- Catalog ----------
@router.get("/catalog", response_model=list[CatalogItemOut])
def list_catalog(kind: str | None = None, user: User = Depends(require_business_access),
                 db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    q = db.query(CatalogItem).filter(CatalogItem.business_id == b.id)
    if kind:
        q = q.filter(CatalogItem.kind == kind)
    return q.all()


@router.post("/catalog", response_model=CatalogItemOut, status_code=201)
def create_catalog_item(payload: CatalogItemIn, user: User = Depends(require_business_access),
                        db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    item = CatalogItem(business_id=b.id, **payload.model_dump())
    db.add(item); db.commit(); db.refresh(item)
    return item


@router.put("/catalog/{item_id}", response_model=CatalogItemOut)
def update_catalog_item(item_id: str, payload: CatalogItemIn,
                        user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    item = db.get(CatalogItem, item_id)
    if not item or item.business_id != b.id:
        raise HTTPException(404, "Item not found")
    for k, v in payload.model_dump().items():
        setattr(item, k, v)
    db.commit(); db.refresh(item)
    return item


@router.delete("/catalog/{item_id}", status_code=204)
def delete_catalog_item(item_id: str, user: User = Depends(require_business_access),
                        db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    item = db.get(CatalogItem, item_id)
    if not item or item.business_id != b.id:
        raise HTTPException(404, "Item not found")
    db.delete(item); db.commit()


# ---------- Orders ----------
@router.get("/orders", response_model=list[OrderOut])
def list_orders(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    # Unpaid orders stay hidden UNLESS the customer claimed payment (UPI) —
    # those must be visible so staff can confirm/reject receipt.
    from sqlalchemy import or_
    orders = db.query(Order).filter(
        Order.business_id == b.id,
        or_(Order.status != "awaiting_payment", Order.payment_claimed.is_(True)),
    ).order_by(Order.created_at.desc()).limit(500).all()
    users = _user_map(db, {o.customer_id for o in orders})
    return [_order_out(o, users) for o in orders]


@router.patch("/orders/{oid}", response_model=OrderOut)
def update_order_status(oid: str, payload: StatusUpdateIn,
                        user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    order = db.get(Order, oid)
    if not order or order.business_id != b.id:
        raise HTTPException(404, "Order not found")
    if order.status in ("completed", "cancelled"):
        raise HTTPException(400, f"Order already {order.status}")
    if order.status == "awaiting_payment":
        raise HTTPException(400, "Order is awaiting payment — use confirm/reject payment")
    if payload.status == "cancelled":
        order.status = "cancelled"
        from app.services.stock import restock
        restock(db, order)
    elif payload.status == "placed":
        order.status = "placed"
        from app.services.stock import deduct_stock
        deduct_stock(db, order)
    else:
        order.status = payload.status
    db.commit(); db.refresh(order)
    notify(db, order.customer_id, "order", f"Order {order.order_number} updated",
           f"Status is now {order.status.replace('_', ' ')}.", order.business_id)
    return _order_response(db, order)


@router.post("/orders/{oid}/confirm-payment", response_model=OrderOut)
def confirm_order_payment(oid: str, user: User = Depends(require_business_access),
                          db: Session = Depends(get_db)):
    """Staff confirms a customer-claimed UPI payment -> order released to
    kitchen/waiters, stock deducted, invoice issued, customer notified."""
    b = _get_owned_business(db, user)
    order = db.get(Order, oid)
    if not order or order.business_id != b.id:
        raise HTTPException(404, "Order not found")
    if order.status != "awaiting_payment" or not order.payment_claimed:
        raise HTTPException(400, "No claimed payment to confirm")
    from app.models.models import Invoice, Payment
    from app.services.notify import notify_business_members
    if order.payment_id:
        p = db.get(Payment, order.payment_id)
        if p:
            p.status = "paid"
            import secrets as _s
            from datetime import datetime as _dt
            db.add(Invoice(payment_id=p.id,
                           number=f"INV-{_dt.utcnow().year}-{db.query(Invoice).count() + 1:05d}-{_s.token_hex(2).upper()}",
                           amount=p.amount, status="issued"))
    order.status = "placed"
    from app.services.stock import deduct_stock
    deduct_stock(db, order)
    where = f" · {order.table_label}" if order.table_label else ""
    notify_business_members(b.id, "order", f"Order {order.order_number}{where} confirmed",
                            f"₹{order.total_amount} · payment confirmed, start preparing",
                            roles=["owner", "manager", "kitchen", "waiter", "cashier"])
    db.commit(); db.refresh(order)
    notify(db, order.customer_id, "order", f"Payment confirmed for {order.order_number}",
           "Your order has been sent to the kitchen.", order.business_id)
    return _order_response(db, order)


@router.post("/orders/{oid}/reject-payment", response_model=OrderOut)
def reject_order_payment(oid: str, user: User = Depends(require_business_access),
                         db: Session = Depends(get_db)):
    """Staff says payment was NOT received -> payment marked failed, order
    stays awaiting_payment so the customer can retry."""
    b = _get_owned_business(db, user)
    order = db.get(Order, oid)
    if not order or order.business_id != b.id:
        raise HTTPException(404, "Order not found")
    if order.status != "awaiting_payment":
        raise HTTPException(400, f"Order is {order.status}")
    order.payment_claimed = False
    if order.payment_id:
        from app.models.models import Payment
        p = db.get(Payment, order.payment_id)
        if p and p.status == "claimed":
            p.status = "failed"
    db.commit(); db.refresh(order)
    notify(db, order.customer_id, "order", f"Payment update for {order.order_number}",
           "We could not confirm your payment. Please try again.", order.business_id)
    return _order_response(db, order)


# ---------- Bookings ----------
@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    bookings = db.query(Booking).filter(Booking.business_id == b.id).order_by(Booking.start_at.desc()).limit(500).all()
    users = _user_map(db, {bk.customer_id for bk in bookings})
    item_ids = {bk.catalog_item_id for bk in bookings if bk.catalog_item_id}
    item_names = {
        i.id: i.name for i in db.query(CatalogItem).filter(CatalogItem.id.in_(item_ids)).all()
    } if item_ids else {}
    return [_booking_out(bk, users, item_names) for bk in bookings]


@router.patch("/bookings/{bid}", response_model=BookingOut)
def update_booking_status(bid: str, payload: StatusUpdateIn,
                          user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    booking = db.get(Booking, bid)
    if not booking or booking.business_id != b.id:
        raise HTTPException(404, "Booking not found")
    booking.status = payload.status
    db.commit(); db.refresh(booking)
    notify(db, booking.customer_id, "booking", f"Booking {booking.booking_number} updated",
           f"Status is now {booking.status.replace('_', ' ')}.", booking.business_id)
    return _booking_response(db, booking)


# ---------- Employees ----------
@router.get("/employees", response_model=list[UserOut])
def list_employees(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    return db.query(User).filter(User.business_id == b.id, User.user_type == UserType.BUSINESS_EMPLOYEE).all()


@router.post("/employees", response_model=UserOut, status_code=201)
def create_employee(payload: EmployeeCreateIn, user: User = Depends(require_business_access),
                    db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "Email already registered")
    phone = ensure_phone_available(db, payload.phone)
    emp = User(
        email=email, hashed_password=hash_password(payload.password),
        full_name=payload.full_name, phone=phone,
        user_type=UserType.BUSINESS_EMPLOYEE, role=payload.role,
        status=AccountStatus.ACTIVE, business_id=b.id,
    )
    db.add(emp); db.commit(); db.refresh(emp)
    return emp


@router.delete("/employees/{uid}", status_code=204)
def delete_employee(uid: str, user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    emp = db.get(User, uid)
    if not emp or emp.business_id != b.id or emp.user_type != UserType.BUSINESS_EMPLOYEE:
        raise HTTPException(404, "Employee not found")
    db.query(RefreshToken).filter(RefreshToken.user_id == uid).delete(synchronize_session=False)
    db.delete(emp); db.commit()


@router.get("/employee-roles")
def employee_roles():
    from app.core.enums import BUSINESS_EMPLOYEE_ROLES
    return {"roles": BUSINESS_EMPLOYEE_ROLES}


# ---------- QR codes ----------
@router.get("/qr", response_model=list[QROut])
def list_qr(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    return db.query(QRCode).filter(QRCode.business_id == b.id).all()


@router.post("/qr", response_model=QROut, status_code=201)
def create_qr(payload: QRCreateIn, user: User = Depends(require_business_access),
              db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    code = secrets.token_urlsafe(8)
    qr = QRCode(business_id=b.id, code=code, **payload.model_dump())
    db.add(qr); db.commit(); db.refresh(qr)
    return qr


@router.delete("/qr/{qid}", status_code=204)
def delete_qr(qid: str, user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    qr = db.get(QRCode, qid)
    if not qr or qr.business_id != b.id:
        raise HTTPException(404, "QR code not found")
    db.delete(qr); db.commit()


# ---------- Dine tables (QR per table) ----------
@router.get("/tables")
def list_tables(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    tables = db.query(DineTable).filter(DineTable.business_id == b.id).order_by(DineTable.label).all()
    out = []
    for t in tables:
        qr = db.query(QRCode).filter(QRCode.target_type == "table", QRCode.target_id == t.id).first()
        open_order = db.query(Order).filter(
            Order.table_id == t.id,
            Order.status.notin_(["completed", "cancelled", "awaiting_payment"]),
        ).first()
        out.append({
            "id": t.id, "business_id": t.business_id, "label": t.label,
            "seats": t.seats, "section": t.section, "is_active": t.is_active,
            "qr_code": qr.code if qr else None,
            "status": "busy" if open_order else "free",
            "open_order": open_order.order_number if open_order else None,
        })
    return out


@router.post("/tables", status_code=201)
def create_table(payload: DineTableIn, user: User = Depends(require_business_access),
                 db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    table = DineTable(business_id=b.id, **payload.model_dump())
    db.add(table)
    db.flush()
    # Auto-generate the table's QR code
    qr = QRCode(business_id=b.id, code=secrets.token_urlsafe(8),
                target_type="table", target_id=table.id, label=table.label)
    db.add(qr)
    db.commit(); db.refresh(table)
    return {"id": table.id, "label": table.label, "seats": table.seats,
            "section": table.section, "qr_code": qr.code, "business_slug": b.slug}


@router.delete("/tables/{tid}", status_code=204)
def delete_table(tid: str, user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    table = db.get(DineTable, tid)
    if not table or table.business_id != b.id:
        raise HTTPException(404, "Table not found")
    db.query(QRCode).filter(QRCode.target_type == "table", QRCode.target_id == tid).delete()
    db.delete(table); db.commit()


# ---------- Reviews (business view) ----------
@router.get("/reviews")
def list_reviews(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    rows = db.query(Review).filter(Review.business_id == b.id).order_by(Review.created_at.desc()).all()
    return [
        {"id": r.id, "rating": r.rating, "title": r.title, "body": r.body,
         "sentiment": r.sentiment, "ai_reply": r.ai_reply, "is_visible": r.is_visible,
         "customer_id": r.customer_id, "created_at": r.created_at.isoformat()}
        for r in rows
    ]


@router.get("/analytics")
def business_analytics(days: int = 30, user: User = Depends(require_business_access),
                       db: Session = Depends(get_db)):
    """Sales, orders, bookings and QR scans over time + top items."""
    if days < 1 or days > 366:
        raise HTTPException(422, "days must be between 1 and 366")
    from sqlalchemy import func
    b = _get_owned_business(db, user)
    since = datetime.utcnow() - timedelta(days=days)
    orders = db.query(Order).filter(Order.business_id == b.id, Order.created_at >= since).all()
    bookings = db.query(Booking).filter(Booking.business_id == b.id, Booking.created_at >= since).all()
    revenue = sum(o.total_amount for o in orders if o.status == "paid" or o.status == "completed")
    # daily series
    daily: dict[str, dict] = {}
    for o in orders:
        d = o.created_at.date().isoformat()
        daily.setdefault(d, {"date": d, "orders": 0, "revenue": 0.0})
        daily[d]["orders"] += 1
        if o.status == "completed":
            daily[d]["revenue"] += o.total_amount
    # top items
    item_counts: dict[str, dict] = {}
    for o in orders:
        for it in json.loads(o.items_json or "[]"):
            e = item_counts.setdefault(it["name"], {"name": it["name"], "qty": 0, "revenue": 0.0})
            e["qty"] += it["qty"]
            e["revenue"] += it["price"] * it["qty"]
    qr_total = db.query(func.coalesce(func.sum(QRCode.scan_count), 0)).filter(QRCode.business_id == b.id).scalar()
    review_avg = db.query(func.avg(Review.rating)).filter(Review.business_id == b.id, Review.is_visible.is_(True)).scalar()
    return {
        "period_days": days,
        "totals": {
            "orders": len(orders), "bookings": len(bookings),
            "revenue": round(revenue, 2), "qr_scans": int(qr_total or 0),
            "avg_rating": round(float(review_avg), 2) if review_avg else None,
        },
        "daily": sorted(daily.values(), key=lambda x: x["date"]),
        "top_items": sorted(item_counts.values(), key=lambda x: -x["revenue"])[:10],
    }


# ---------- AI copilot ----------
@router.post("/ai/suggest-items")
def ai_suggest_items(payload: dict, user: User = Depends(require_business_access),
                     db: Session = Depends(get_db)):
    from app.services import ai as ai_service
    b = _get_owned_business(db, user)
    kind = payload.get("kind") or "product"
    hint = payload.get("hint")
    existing = [i.name for i in db.query(CatalogItem).filter(CatalogItem.business_id == b.id).all()]
    items = ai_service.suggest_catalog_items(
        b.category.slug if b.category else "business", b.name, kind, existing, hint)
    return {"suggestions": items, "kind": kind}


@router.get("/ai/insights")
def ai_insights(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    from app.services import ai as ai_service
    b = _get_owned_business(db, user)
    month_start = datetime.utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    stats = {
        "business": b.name, "category": b.category.name if b.category else None,
        "city": b.city,
        "orders_this_month": db.query(Order).filter(Order.business_id == b.id, Order.created_at >= month_start).count(),
        "orders_total": db.query(Order).filter(Order.business_id == b.id).count(),
        "bookings_total": db.query(Booking).filter(Booking.business_id == b.id).count(),
        "catalog_items": db.query(CatalogItem).filter(CatalogItem.business_id == b.id).count(),
        "employees": db.query(User).filter(User.business_id == b.id, User.user_type == UserType.BUSINESS_EMPLOYEE).count(),
        "qr_codes": db.query(QRCode).filter(QRCode.business_id == b.id).count(),
        "avg_rating": None,
    }
    avg = [r[0] for r in db.query(Review.rating).filter(Review.business_id == b.id, Review.is_visible.is_(True)).all()]
    if avg:
        stats["avg_rating"] = round(sum(avg) / len(avg), 2)
        stats["review_count"] = len(avg)
    sub = db.query(Subscription).filter(Subscription.business_id == b.id).first()
    if sub:
        stats["subscription"] = {"plan": sub.plan.name if sub.plan else None, "status": sub.status.value}
    return {"stats": stats, "insights": ai_service.business_insights(stats)}


@router.post("/ai/chat")
def ai_chat(payload: dict, user: User = Depends(require_business_access),
            db: Session = Depends(get_db)):
    from app.services import ai as ai_service
    b = _get_owned_business(db, user)
    context = {
        "business": b.name, "category": b.category.name if b.category else None,
        "city": b.city, "description": b.description,
        "catalog_count": db.query(CatalogItem).filter(CatalogItem.business_id == b.id).count(),
        "orders": db.query(Order).filter(Order.business_id == b.id).count(),
        "bookings": db.query(Booking).filter(Booking.business_id == b.id).count(),
    }
    return {"reply": ai_service.copilot_chat(payload.get("message", ""), context)}


# ---------- Subscription ----------
@router.get("/subscription")
def get_subscription(user: User = Depends(require_business_access), db: Session = Depends(get_db)):
    b = _get_owned_business(db, user)
    sub = db.query(Subscription).filter(Subscription.business_id == b.id).first()
    if not sub:
        raise HTTPException(404, "No subscription")
    return {
        "id": sub.id, "status": sub.status.value, "billing_cycle": sub.billing_cycle,
        "current_period_start": sub.current_period_start.isoformat(),
        "current_period_end": sub.current_period_end.isoformat(),
        "trial_ends_at": sub.trial_ends_at.isoformat() if sub.trial_ends_at else None,
        "plan": {"id": sub.plan.id, "name": sub.plan.name, "monthly_price": sub.plan.monthly_price,
                 "annual_price": sub.plan.annual_price, "currency": sub.plan.currency,
                 "max_employees": sub.plan.max_employees} if sub.plan else None,
    }


@router.post("/subscription/checkout", status_code=201)
def create_subscription_checkout(payload: SubscriptionCheckoutIn,
                                 user: User = Depends(require_business_access),
                                 db: Session = Depends(get_db)):
    """Create a server-priced subscription payment for the current business."""
    if not _is_owner_or_manager(user):
        raise HTTPException(403, "Owner or manager only")
    b = _get_owned_business(db, user)
    plan = db.get(SubscriptionPlan, payload.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(404, "Subscription plan not found")
    amount = plan.annual_price if payload.billing_cycle == "annual" else plan.monthly_price
    if amount <= 0:
        raise HTTPException(400, "This plan does not require payment")

    from app.models.models import Payment
    sub = db.query(Subscription).filter(Subscription.business_id == b.id).first()
    if sub:
        sub.plan_id = plan.id
        sub.billing_cycle = payload.billing_cycle
    else:
        period_end = datetime.utcnow() + timedelta(days=365 if payload.billing_cycle == "annual" else 30)
        sub = Subscription(
            business_id=b.id, plan_id=plan.id, billing_cycle=payload.billing_cycle,
            status=SubscriptionStatus.TRIALING, current_period_start=datetime.utcnow(),
            current_period_end=period_end, trial_ends_at=datetime.utcnow() + timedelta(days=plan.trial_days),
        )
        db.add(sub); db.flush()

    payment = Payment(
        payer_user_id=user.id, business_id=b.id, kind="subscription", amount=amount,
        currency=plan.currency, status="created",
        description=f"{plan.name} plan ({payload.billing_cycle})",
        metadata_json=json.dumps({"subscription_id": sub.id, "plan_id": plan.id,
                                  "billing_cycle": payload.billing_cycle,
                                  "method": payload.payment_method}),
    )
    db.add(payment); db.commit(); db.refresh(payment)

    # Direct UPI: money goes straight to the company's UPI ID. The business
    # pays in their UPI app, taps "I've paid", and a company admin confirms
    # receipt before the subscription activates.
    if payload.payment_method == "upi":
        vpa = settings.company_upi_vpa
        if not vpa:
            db.delete(payment); db.commit()
            raise HTTPException(503, "UPI subscription payments are not configured")
        from urllib.parse import quote
        payee = settings.company_upi_payee_name or "BizPlatform"
        reference = f"SUB-{payment.id[:8].upper()}"
        intent = (f"upi://pay?pa={quote(vpa)}&pn={quote(payee)}"
                  f"&am={amount:.2f}&cu={plan.currency}&tn={quote(reference)}")
        qr_url = (f"/api/qr/upi.png?vpa={quote(vpa)}&pn={quote(payee)}"
                  f"&am={amount:.2f}&tn={quote(reference)}")
        return {
            "payment": {"id": payment.id, "amount": amount, "currency": plan.currency,
                        "method": "upi", "status": payment.status},
            "subscription_id": sub.id,
            "upi": {"vpa": vpa, "payee_name": payee, "intent_url": intent,
                    "qr_url": qr_url, "amount": amount, "currency": plan.currency,
                    "reference": reference},
        }

    razorpay_order_id = f"sub_{payment.id}_{secrets.token_hex(4)}"
    if settings.razorpay_key_id:
        import razorpay
        try:
            rzp_order = razorpay.Client(auth=(settings.razorpay_key_id, settings.razorpay_key_secret)).order.create({
                "amount": int(round(amount * 100)), "currency": plan.currency,
                "receipt": f"sub_{payment.id[:16]}", "notes": {"payment_id": payment.id, "kind": "subscription"},
            })
            razorpay_order_id = rzp_order["id"]
        except Exception as exc:
            db.rollback()
            raise HTTPException(502, "Unable to create Razorpay subscription order") from exc
    payment.razorpay_order_id = razorpay_order_id
    db.commit(); db.refresh(payment)
    return {
        "payment": {"id": payment.id, "razorpay_order_id": razorpay_order_id,
                    "amount": int(round(payment.amount * 100)), "currency": payment.currency,
                    "key_id": settings.razorpay_key_id or "test_key", "method": "razorpay"},
        "subscription_id": sub.id,
    }


@router.get("/plans")
def available_plans(db: Session = Depends(get_db)):
    return [
        {"id": p.id, "name": p.name, "slug": p.slug, "description": p.description,
         "monthly_price": p.monthly_price, "annual_price": p.annual_price,
         "currency": p.currency, "trial_days": p.trial_days, "max_employees": p.max_employees,
         "features": p.features}
        for p in db.query(SubscriptionPlan).filter(SubscriptionPlan.is_active.is_(True)).all()
    ]
