"""People (public/customer) API: business discovery, public business
pages, orders, bookings, reviews, QR resolution, personal data."""
import json
import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import bearer, get_current_user
from app.core.security import decode_token
from app.core.enums import BusinessStatus, UserType
from app.models.models import (
    Booking, Business, BusinessCategory, CatalogItem, DineTable, Favorite,
    Notification, Order, Payment, QRCode, Review, User,
)
from app.schemas.business import (
    BookingCreateIn, BookingOut, CatalogItemOut, OrderCreateIn, OrderOut,
    ReviewCreateIn, ReviewOut,
)
from app.services import ai as ai_service
from app.services.notify import notify, notify_business_members

router = APIRouter(prefix="/api/people", tags=["people"])


# ---------- Discovery (public) ----------
@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    cats = db.query(BusinessCategory).filter(BusinessCategory.is_active.is_(True)).all()
    counts = dict(
        db.query(Business.category_id, func.count(Business.id))
        .filter(Business.status == BusinessStatus.ACTIVE)
        .group_by(Business.category_id).all()
    )
    return [
        {"id": c.id, "name": c.name, "slug": c.slug, "description": c.description,
         "icon": c.icon, "business_count": counts.get(c.id, 0)}
        for c in cats
    ]


def _distance_km(lat1, lon1, lat2, lon2) -> float:
    from math import asin, cos, radians, sin, sqrt
    R = 6371.0
    p1, p2 = radians(lat1), radians(lat2)
    dp, dl = radians(lat2 - lat1), radians(lon2 - lon1)
    a = sin(dp / 2) ** 2 + cos(p1) * cos(p2) * sin(dl / 2) ** 2
    return 2 * R * asin(sqrt(a))


@router.get("/businesses")
def search_businesses(
    q: str | None = None,
    category: str | None = None,
    city: str | None = None,
    min_rating: float | None = None,
    lat: float | None = None,
    lng: float | None = None,
    radius_km: float | None = None,
    limit: int = 50, offset: int = 0,
    db: Session = Depends(get_db),
):
    query = db.query(Business).filter(Business.status == BusinessStatus.ACTIVE)
    if category:
        cat = db.query(BusinessCategory).filter(BusinessCategory.slug == category).first()
        if cat:
            query = query.filter(Business.category_id == cat.id)
    if city:
        query = query.filter(func.lower(Business.city) == city.lower())
    if q:
        like = f"%{q}%"
        query = query.filter(or_(Business.name.ilike(like), Business.tagline.ilike(like),
                                 Business.description.ilike(like), Business.city.ilike(like)))
    rows = query.order_by(Business.created_at.desc()).offset(offset).limit(min(limit, 100)).all()

    out = []
    for b in rows:
        if lat is not None and lng is not None and b.latitude is not None and b.longitude is not None:
            dist = _distance_km(lat, lng, b.latitude, b.longitude)
            if radius_km is not None and dist > radius_km:
                continue
        else:
            dist = None
        avg = db.query(func.avg(Review.rating)).filter(Review.business_id == b.id, Review.is_visible.is_(True)).scalar()
        out.append({
            "id": b.id, "name": b.name, "slug": b.slug, "tagline": b.tagline,
            "logo_url": b.logo_url, "cover_url": b.cover_url, "city": b.city,
            "address": b.address, "phone": b.phone, "latitude": b.latitude,
            "longitude": b.longitude, "is_verified": b.is_verified,
            "category": {"name": b.category.name, "slug": b.category.slug} if b.category else None,
            "distance_km": round(dist, 2) if dist is not None else None,
            "rating_avg": round(float(avg), 2) if avg else None,
            "review_count": db.query(func.count(Review.id)).filter(Review.business_id == b.id, Review.is_visible.is_(True)).scalar(),
        })
    if min_rating is not None:
        out = [b for b in out if (b["rating_avg"] or 0) >= min_rating]
    if lat is not None and lng is not None:
        out.sort(key=lambda b: b["distance_km"] if b["distance_km"] is not None else 9999)
    return out


@router.get("/businesses/{slug}")
def public_business(slug: str, db: Session = Depends(get_db)):
    b = db.query(Business).filter(Business.slug == slug, Business.status == BusinessStatus.ACTIVE).first()
    if not b:
        raise HTTPException(404, "Business not found")
    avg = db.query(func.avg(Review.rating)).filter(Review.business_id == b.id, Review.is_visible.is_(True)).scalar()
    reviews = db.query(Review).filter(Review.business_id == b.id, Review.is_visible.is_(True)) \
        .order_by(Review.created_at.desc()).limit(20).all()
    items = db.query(CatalogItem).filter(CatalogItem.business_id == b.id, CatalogItem.is_available.is_(True)).all()
    return {
        "id": b.id, "name": b.name, "slug": b.slug, "tagline": b.tagline,
        "description": b.description, "logo_url": b.logo_url, "cover_url": b.cover_url,
        "phone": b.phone, "email": b.email, "address": b.address, "city": b.city,
        "state": b.state, "country": b.country, "latitude": b.latitude, "longitude": b.longitude,
        "opening_hours": b.opening_hours, "is_verified": b.is_verified,
        "category": {"name": b.category.name, "slug": b.category.slug} if b.category else None,
        "rating_avg": round(float(avg), 2) if avg else None,
        "review_count": len(reviews),
        "catalog": [CatalogItemOut.model_validate(i).model_dump() for i in items],
        "reviews": [ReviewOut.model_validate(r).model_dump() for r in reviews],
    }


# ---------- QR resolution (public) ----------
@router.get("/qr/{code}")
def resolve_qr(code: str, db: Session = Depends(get_db)):
    qr = db.query(QRCode).filter(QRCode.code == code, QRCode.is_active.is_(True)).first()
    if not qr:
        raise HTTPException(404, "QR code not found")
    qr.scan_count += 1
    qr.last_scanned_at = datetime.utcnow()
    db.commit()
    b = db.get(Business, qr.business_id)
    target = {"type": qr.target_type, "id": qr.target_id, "label": qr.label}
    if qr.target_type == "business" or not qr.target_id:
        return {"redirect": f"/business/{b.slug}", "business": b.slug, "target": target}
    if qr.target_type == "table":
        table = db.get(DineTable, qr.target_id)
        label = table.label if table else qr.label
        return {"redirect": f"/business/{b.slug}?table={qr.code}", "business": b.slug,
                "target": {**target, "label": label}}
    return {
        "redirect": f"/business/{b.slug}?qr={qr.target_type}:{qr.target_id}",
        "business": b.slug, "target": target,
    }


# ---------- Table QR status / serve ----------
@router.get("/tables/{code}/status")
def table_status(code: str, db: Session = Depends(get_db)):
    """Public status of a table: label + open order state. Used by the
    guest ordering page and by waiters who scan the table QR after serving."""
    qr = db.query(QRCode).filter(QRCode.code == code, QRCode.target_type == "table",
                                 QRCode.is_active.is_(True)).first()
    if not qr:
        raise HTTPException(404, "Table QR not found")
    table = db.get(DineTable, qr.target_id)
    if not table:
        raise HTTPException(404, "Table not found")
    open_orders = db.query(Order).filter(
        Order.table_id == table.id,
        Order.status.notin_(["completed", "cancelled"]),
    ).order_by(Order.created_at.desc()).all()
    b = db.get(Business, qr.business_id)
    return {
        "table": {"id": table.id, "label": table.label, "seats": table.seats, "section": table.section},
        "business": {"slug": b.slug, "name": b.name},
        "open_orders": [
            {"id": o.id, "order_number": o.order_number, "status": o.status,
             "total": o.total_amount, "guests": o.guests, "payment_method": o.payment_method,
             "items": json.loads(o.items_json or "[]")}
            for o in open_orders
        ],
        "is_free": len(open_orders) == 0,
    }


@router.post("/tables/{code}/serve")
def serve_table_order(code: str,
                      creds: HTTPAuthorizationCredentials | None = Depends(bearer),
                      db: Session = Depends(get_db)):
    """Staff-only: a logged-in business owner/employee scans the table QR
    after serving — marks the oldest 'ready' order completed, freeing the
    table for the next order."""
    qr = db.query(QRCode).filter(QRCode.code == code, QRCode.target_type == "table",
                                 QRCode.is_active.is_(True)).first()
    if not qr:
        raise HTTPException(404, "Table QR not found")
    # Require a staff token belonging to this business.
    if creds is None:
        raise HTTPException(401, "Staff login required to mark orders served")
    payload = decode_token(creds.credentials)
    staff = db.get(User, payload["sub"]) if payload else None
    if (not staff or staff.business_id != qr.business_id
            or staff.user_type not in (UserType.BUSINESS_OWNER, UserType.BUSINESS_EMPLOYEE)):
        raise HTTPException(403, "Only staff of this business can mark orders served")
    order = db.query(Order).filter(
        Order.table_id == qr.target_id, Order.status == "ready",
    ).order_by(Order.created_at).first()
    if not order:
        raise HTTPException(404, "No ready order for this table")
    order.status = "completed"
    db.commit()
    return {"ok": True, "order_number": order.order_number, "status": "completed"}


# ---------- Orders / bookings / reviews (person auth) ----------
def _require_person(user: User = Depends(get_current_user)) -> User:
    if user.user_type != UserType.PERSON:
        raise HTTPException(403, "Customer account required")
    return user


@router.post("/orders")
def place_order(payload: OrderCreateIn, user: User = Depends(_require_person),
                db: Session = Depends(get_db)):
    """Creates an order in 'awaiting_payment' status plus a Payment record.
    The order only becomes 'placed' (visible to kitchen/waiters) after the
    payment is verified via /api/payments/verify."""
    b = db.get(Business, payload.business_id)
    if not b or b.status != BusinessStatus.ACTIVE:
        raise HTTPException(404, "Business not available")

    # Optional QR table context
    table = None
    if payload.table_code:
        qr = db.query(QRCode).filter(QRCode.code == payload.table_code,
                                     QRCode.target_type == "table", QRCode.is_active.is_(True)).first()
        if qr and qr.business_id == b.id:
            table = db.get(DineTable, qr.target_id)

    # One open order per table; abandoned unpaid orders are auto-cancelled
    if table:
        open_order = db.query(Order).filter(
            Order.table_id == table.id,
            Order.status.notin_(["completed", "cancelled", "awaiting_payment"]),
        ).first()
        if open_order:
            raise HTTPException(409, f"{table.label} already has an open order. Please ask staff to close it first.")
        for stale in db.query(Order).filter(Order.table_id == table.id, Order.status == "awaiting_payment").all():
            stale.status = "cancelled"  # payment was abandoned; free the table

    items, total = [], 0.0
    for it in payload.items:
        ci = db.get(CatalogItem, it.catalog_item_id)
        if not ci or ci.business_id != b.id or not ci.is_available:
            raise HTTPException(400, f"Item {it.catalog_item_id} unavailable")
        if ci.stock is not None and ci.stock < it.qty:
            raise HTTPException(400, f"Only {ci.stock} left of {ci.name}")
        line = {"catalog_item_id": ci.id, "name": ci.name, "qty": it.qty, "price": ci.price}
        items.append(line)
        total += ci.price * it.qty
        # Stock is deducted only when payment is confirmed (see services/stock.py)

    order = Order(
        business_id=b.id, customer_id=user.id,
        order_number=f"ORD-{secrets.token_hex(4).upper()}",
        status="awaiting_payment", total_amount=round(total, 2),
        items_json=json.dumps(items), notes=payload.notes,
        table_id=table.id if table else None,
        table_label=table.label if table else None,
        guests=payload.guests,
        payment_method=payload.payment_method if payload.payment_method in ("online", "upi", "cash") else "online",
    )
    db.add(order)
    db.flush()

    from app.models.models import Payment
    is_cash = order.payment_method == "cash"
    rzp_oid = f"cash_{secrets.token_hex(6)}" if is_cash else f"order_pending_{secrets.token_hex(6)}"
    payment = Payment(
        payer_user_id=user.id, business_id=b.id, kind="order",
        amount=order.total_amount, currency="INR",
        status="cash_pending" if is_cash else "created",
        razorpay_order_id=rzp_oid,
        description=f"Order {order.order_number} at {b.name}",
        metadata_json=json.dumps({"order_id": order.id}),
    )
    db.add(payment)
    order.payment_id = payment.id
    if is_cash:
        # Cash orders surface immediately to owner/cashier as "payment
        # pending" — staff taps "cash received" to release to kitchen.
        order.payment_claimed = True
    db.commit(); db.refresh(order)
    notify(db, user.id, "order", f"Order {order.order_number} created",
           "We are waiting for payment confirmation.", b.id)
    db.refresh(payment)
    if is_cash:
        notify_business_members(b.id, "order",
                                f"Cash order {order.order_number}{' · ' + table.label if table else ''}",
                                f"₹{order.total_amount} · pay cash on pickup — confirm when received",
                                roles=["owner", "manager", "cashier", "waiter"])

    resp = {
        "order": OrderOut.model_validate(order).model_dump(mode="json"),
        "payment": {"id": payment.id, "razorpay_order_id": rzp_oid,
                    "amount": int(order.total_amount * 100), "currency": "INR",
                    "method": order.payment_method},
    }
    # UPI direct-pay option: business attached a UPI ID — customer can pay
    # from any UPI app and the owner confirms receipt in real time.
    if getattr(b, "upi_vpa", None):
        from urllib.parse import quote
        vpa, payee = b.upi_vpa, (b.upi_payee_name or b.name)
        intent = (f"upi://pay?pa={quote(vpa)}&pn={quote(payee)}"
                  f"&am={order.total_amount:.2f}&cu=INR&tn={quote(order.order_number)}")
        resp["upi"] = {
            "vpa": vpa, "payee_name": payee, "intent_url": intent,
            "qr_url": (f"/api/qr/upi.png?vpa={quote(vpa)}&pn={quote(payee)}"
                       f"&am={order.total_amount:.2f}&tn={quote(order.order_number)}"),
        }
    return resp


@router.get("/orders")
def my_orders(user: User = Depends(_require_person), db: Session = Depends(get_db)):
    orders = db.query(Order).filter(Order.customer_id == user.id) \
        .order_by(Order.created_at.desc()).limit(500).all()
    names = {b.id: b.name for b in db.query(Business.id, Business.name).all()}
    return [{**OrderOut.model_validate(o).model_dump(mode="json"), "business_name": names.get(o.business_id)}
            for o in orders]


@router.get("/orders/{oid}/track")
def track_order(oid: str, user: User = Depends(_require_person), db: Session = Depends(get_db)):
    """Live order tracking: status timeline + business info for the
    customer-facing progress view."""
    order = db.get(Order, oid)
    if not order or order.customer_id != user.id:
        raise HTTPException(404, "Order not found")
    b = db.get(Business, order.business_id)
    return {
        "id": order.id, "order_number": order.order_number, "status": order.status,
        "total_amount": order.total_amount, "items": json.loads(order.items_json or "[]"),
        "table_label": order.table_label, "created_at": order.created_at.isoformat(),
        "business": {"name": b.name, "slug": b.slug, "phone": b.phone, "logo_url": b.logo_url},
        "payment_claimed": order.payment_claimed,
        "guests": order.guests, "payment_method": order.payment_method,
    }


@router.post("/orders/{oid}/claim-paid")
def claim_order_paid(oid: str, user: User = Depends(_require_person),
                     db: Session = Depends(get_db)):
    """Customer paid via UPI (or any direct method): flags the order so the
    business owner sees 'payment claimed' and confirms receipt in real time."""
    order = db.get(Order, oid)
    if not order or order.customer_id != user.id:
        raise HTTPException(404, "Order not found")
    if order.status != "awaiting_payment":
        raise HTTPException(400, f"Order is already {order.status}")
    if order.payment_method == "cash":
        raise HTTPException(400, "This is a cash order — pay the business directly")
    order.payment_claimed = True
    if order.payment_id:
        p = db.get(Payment, order.payment_id)
        if p and p.status == "created":
            p.status = "claimed"
    db.commit()
    notify_business_members(order.business_id, "payment",
                            f"Payment claimed for {order.order_number}",
                            f"₹{order.total_amount} · customer says paid — please verify & confirm",
                            roles=["owner", "manager", "cashier"])
    return {"ok": True, "status": "awaiting_confirmation"}


@router.post("/orders/{oid}/cancel")
def cancel_my_order(oid: str, user: User = Depends(_require_person),
                    db: Session = Depends(get_db)):
    order = db.get(Order, oid)
    if not order or order.customer_id != user.id:
        raise HTTPException(404, "Order not found")
    if order.status in ("completed", "cancelled"):
        raise HTTPException(400, f"Order already {order.status}")
    order.status = "cancelled"
    from app.services.stock import restock
    restock(db, order)
    db.commit()
    return {"ok": True, "status": "cancelled"}


class EstimateIn(BaseModel):
    items: list[dict]  # [{catalog_item_id, qty}]


@router.post("/businesses/{slug}/estimate")
def order_estimate(slug: str, payload: EstimateIn, db: Session = Depends(get_db)):
    """Predicted prep time: max of item prep times for food service,
    sum for retail-style businesses; falls back to category defaults."""
    b = db.query(Business).filter(Business.slug == slug, Business.status == BusinessStatus.ACTIVE).first()
    if not b:
        raise HTTPException(404, "Business not found")
    cat_slug = b.category.slug if b.category else ""
    parallel = cat_slug in ("restaurants", "hotels", "cafes")
    times = []
    for it in payload.items:
        ci = db.get(CatalogItem, it.get("catalog_item_id", ""))
        if ci and ci.business_id == b.id and ci.prep_time_minutes:
            times.append(ci.prep_time_minutes * max(1, int(it.get("qty", 1))))
    if times:
        est = max(times) if parallel else sum(times)
    else:
        est = {"restaurants": 25, "hotels": 30, "cafes": 20, "grocery": 15,
               "retail": 10, "salons": 45, "gyms": 5, "clinics": 20,
               "coaching": 5}.get(cat_slug, 20)
    return {"estimated_minutes": est, "parallel_prep": parallel}


class PeopleChatIn(BaseModel):
    slug: str
    message: str


@router.post("/ai/chat")
def people_ai_chat(payload: PeopleChatIn, db: Session = Depends(get_db)):
    """Customer-facing AI assistant: answers questions about a business using
    its live menu, hours, location and reviews."""
    b = db.query(Business).filter(Business.slug == payload.slug,
                                  Business.status == BusinessStatus.ACTIVE).first()
    if not b:
        raise HTTPException(404, "Business not found")
    items = db.query(CatalogItem).filter(CatalogItem.business_id == b.id,
                                         CatalogItem.is_available.is_(True)).limit(60).all()
    ctx = {
        "business": {"name": b.name, "category": b.category.name if b.category else None,
                     "city": b.city, "address": b.address,
                     "opening_hours": b.opening_hours, "description": (b.description or "")[:500]},
        "menu_or_catalog": [{"name": i.name, "price": i.price,
                             "kind": i.kind, "stock": i.stock,
                             "prep_time_minutes": i.prep_time_minutes}
                            for i in items],
    }
    reply = ai_service.copilot_chat(
        f"(customer asking) {payload.message}",
        {**ctx, "role": "customer assistant for this business"})
    return {"reply": reply}


@router.post("/bookings", response_model=BookingOut, status_code=201)
def create_booking(payload: BookingCreateIn, user: User = Depends(_require_person),
                   db: Session = Depends(get_db)):
    b = db.get(Business, payload.business_id)
    if not b or b.status != BusinessStatus.ACTIVE:
        raise HTTPException(404, "Business not available")
    if payload.start_at <= datetime.utcnow():
        raise HTTPException(400, "Booking must start in the future")
    if payload.end_at and payload.end_at <= payload.start_at:
        raise HTTPException(400, "End time must be after start time")
    if payload.catalog_item_id:
        conflict = db.query(Booking).filter(
            Booking.business_id == b.id,
            Booking.catalog_item_id == payload.catalog_item_id,
            Booking.status.in_(["pending", "confirmed", "checked_in"]),
            Booking.start_at < (payload.end_at or payload.start_at),
            Booking.end_at > payload.start_at if payload.end_at else False,
        ).first()
        if conflict:
            raise HTTPException(409, "This time slot is already booked")
    total = 0.0
    if payload.catalog_item_id:
        ci = db.get(CatalogItem, payload.catalog_item_id)
        if not ci or ci.business_id != b.id:
            raise HTTPException(400, "Invalid catalog item")
        total = ci.price
    booking = Booking(
        business_id=b.id, customer_id=user.id,
        catalog_item_id=payload.catalog_item_id,
        booking_number=f"BK-{secrets.token_hex(4).upper()}",
        status="pending", start_at=payload.start_at, end_at=payload.end_at,
        guests=payload.guests, total_amount=total, notes=payload.notes,
    )
    db.add(booking)
    db.commit(); db.refresh(booking)
    notify_business_members(b.id, "booking", f"New booking {booking.booking_number}",
                            f"{payload.start_at} · {payload.guests} guests", roles=["owner", "manager", "receptionist"])
    notify(db, user.id, "booking", f"Booking {booking.booking_number} requested",
           "The business will review and confirm your booking.", b.id)
    return booking


@router.post("/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: str, user: User = Depends(_require_person),
                   db: Session = Depends(get_db)):
    booking = db.get(Booking, booking_id)
    if not booking or booking.customer_id != user.id:
        raise HTTPException(404, "Booking not found")
    if booking.status in ("completed", "cancelled", "no_show"):
        raise HTTPException(400, f"Booking already {booking.status}")
    booking.status = "cancelled"
    db.commit()
    notify_business_members(booking.business_id, "booking", f"Booking {booking.booking_number} cancelled",
                            f"{booking.start_at} · customer cancelled", roles=["owner", "manager", "receptionist"])
    return {"ok": True, "status": "cancelled"}


@router.get("/bookings")
def my_bookings(user: User = Depends(_require_person), db: Session = Depends(get_db)):
    bookings = db.query(Booking).filter(Booking.customer_id == user.id) \
        .order_by(Booking.start_at.desc()).limit(500).all()
    names = {b.id: b.name for b in db.query(Business.id, Business.name).all()}
    return [{**BookingOut.model_validate(b).model_dump(mode="json"), "business_name": names.get(b.business_id)}
            for b in bookings]


@router.post("/reviews", response_model=ReviewOut, status_code=201)
def create_review(payload: ReviewCreateIn, user: User = Depends(_require_person),
                  db: Session = Depends(get_db)):
    b = db.get(Business, payload.business_id)
    if not b or b.status != BusinessStatus.ACTIVE:
        raise HTTPException(404, "Business not found")
    existing = db.query(Review).filter(Review.business_id == b.id, Review.customer_id == user.id).first()
    if existing:
        raise HTTPException(409, "You already reviewed this business")
    review = Review(business_id=b.id, customer_id=user.id, rating=payload.rating,
                    title=payload.title, body=payload.body)
    db.add(review)
    db.commit(); db.refresh(review)
    # Async-ish AI sentiment (runs inline; falls back fast without key)
    review.sentiment = ai_service.analyze_review_sentiment(payload.body)
    db.commit(); db.refresh(review)
    return review


@router.get("/reviews/{business_id}", response_model=list[ReviewOut])
def business_reviews(business_id: str, db: Session = Depends(get_db)):
    return db.query(Review).filter(Review.business_id == business_id, Review.is_visible.is_(True)) \
        .order_by(Review.created_at.desc()).limit(100).all()


@router.post("/reviews/{review_id}/ai-reply")
def generate_ai_reply(review_id: str, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    review = db.get(Review, review_id)
    if not review:
        raise HTTPException(404, "Review not found")
    # Business owner/manager or company admin may generate replies
    allowed = user.is_super_admin or (
        user.business_id == review.business_id and user.user_type in (UserType.BUSINESS_OWNER, UserType.BUSINESS_EMPLOYEE)
    )
    if not allowed:
        raise HTTPException(403, "Not allowed")
    b = db.get(Business, review.business_id)
    review.ai_reply = ai_service.suggest_reply(review.body, b.name if b else "the business")
    db.commit()
    return {"ai_reply": review.ai_reply}


# ---------- Geocoding (OpenStreetMap Nominatim proxy) ----------
@router.get("/geo/search")
def geo_search(q: str):
    """Address → lat/lng suggestions via OpenStreetMap Nominatim."""
    import httpx
    try:
        r = httpx.get("https://nominatim.openstreetmap.org/search",
                      params={"q": q, "format": "json", "limit": 5},
                      headers={"User-Agent": "BizPlatform/1.0"}, timeout=10)
        r.raise_for_status()
        return [{"label": x.get("display_name"), "lat": float(x["lat"]), "lng": float(x["lon"]),
                 "city": x.get("address", {}).get("city") or x.get("address", {}).get("town"),
                 "state": x.get("address", {}).get("state")} for x in r.json()]
    except Exception:  # noqa: BLE001
        return []


# ---------- Favorites ----------
@router.post("/favorites/{business_id}", status_code=201)
def add_favorite(business_id: str, user: User = Depends(_require_person), db: Session = Depends(get_db)):
    if db.query(Favorite).filter(Favorite.user_id == user.id, Favorite.business_id == business_id).first():
        return {"ok": True}
    db.add(Favorite(user_id=user.id, business_id=business_id))
    db.commit()
    return {"ok": True}


@router.delete("/favorites/{business_id}", status_code=204)
def remove_favorite(business_id: str, user: User = Depends(_require_person), db: Session = Depends(get_db)):
    fav = db.query(Favorite).filter(Favorite.user_id == user.id, Favorite.business_id == business_id).first()
    if fav:
        db.delete(fav); db.commit()


@router.get("/favorites")
def my_favorites(user: User = Depends(_require_person), db: Session = Depends(get_db)):
    rows = db.query(Favorite).filter(Favorite.user_id == user.id).order_by(Favorite.created_at.desc()).all()
    out = []
    for f in rows:
        b = db.get(Business, f.business_id)
        if b:
            out.append({"id": b.id, "name": b.name, "slug": b.slug, "logo_url": b.logo_url,
                        "city": b.city, "category": b.category.name if b.category else None})
    return out


@router.get("/notifications", response_model=list[dict])
def my_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Notification).filter(Notification.user_id == user.id) \
        .order_by(Notification.created_at.desc()).limit(100).all()
    return [
        {"id": n.id, "kind": n.kind, "title": n.title, "body": n.body,
         "is_read": n.is_read, "created_at": n.created_at.isoformat()}
        for n in rows
    ]


@router.post("/notifications/{nid}/read")
def mark_notification_read(nid: str, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if not n or n.user_id != user.id:
        raise HTTPException(404, "Notification not found")
    n.is_read = True
    db.commit()
    return {"ok": True}
