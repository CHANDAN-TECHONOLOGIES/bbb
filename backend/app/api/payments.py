"""Payments: Razorpay order creation + server-side signature verification.
Works in 'test mode' (no keys) by returning a stub order so the full
checkout flow can be exercised end-to-end locally."""
import hashlib
import hmac
import json

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.models import Payment, User
from app.services.billing import settle_paid_payment

router = APIRouter(prefix="/api/payments", tags=["payments"])
settings = get_settings()


class CreateOrderIn(BaseModel):
    amount: float = Field(gt=0, le=10_000_000)
    currency: str = Field(default="INR", min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")
    kind: str = Field(default="order", pattern="^(subscription|order|booking|invoice)$")
    description: str | None = Field(default=None, max_length=500)
    business_id: str | None = Field(default=None, max_length=32)
    metadata: dict | None = None


class VerifyIn(BaseModel):
    razorpay_order_id: str = Field(min_length=3, max_length=120)
    razorpay_payment_id: str = Field(min_length=3, max_length=120)
    razorpay_signature: str = Field(min_length=32, max_length=255)


class UpiClaimIn(BaseModel):
    payment_id: str = Field(min_length=1, max_length=32)


def _rzp():
    if not settings.razorpay_key_id:
        return None
    import razorpay
    return razorpay.Client(auth=(settings.razorpay_key_id, settings.razorpay_key_secret))


@router.get("/config")
def payment_config():
    return {"key_id": settings.razorpay_key_id or None, "test_mode": not bool(settings.razorpay_key_id)}


@router.post("/order", status_code=201)
def create_order(payload: CreateOrderIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    amount_paise = int(round(payload.amount * 100))
    if amount_paise < 100:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Amount must be at least ₹1")
    client = _rzp()
    if client:
        try:
            rzp_order = client.order.create({
                "amount": amount_paise, "currency": payload.currency,
                "receipt": f"rcpt_{payload.kind}_{user.id[:8]}",
                "notes": {"kind": payload.kind, "user_id": user.id},
            })
            order_id = rzp_order["id"]
        except Exception as e:  # noqa: BLE001
            raise HTTPException(502, f"Razorpay error: {e}")
    else:
        order_id = f"order_test_{payload.kind}_{user.id[:6]}"

    payment = Payment(
        payer_user_id=user.id, business_id=payload.business_id,
        kind=payload.kind, amount=payload.amount, currency=payload.currency,
        status="created", razorpay_order_id=order_id,
        description=payload.description,
        metadata_json=json.dumps(payload.metadata or {}),
    )
    db.add(payment)
    db.commit(); db.refresh(payment)
    return {"payment_id": payment.id, "razorpay_order_id": order_id,
            "amount": amount_paise, "currency": payload.currency,
            "key_id": settings.razorpay_key_id or "test_key"}


@router.post("/verify")
def verify_payment(payload: VerifyIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    payment = db.query(Payment).filter(Payment.razorpay_order_id == payload.razorpay_order_id).first()
    if not payment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found")
    if payment.payer_user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Payment belongs to another user")
    if payment.status == "paid":
        return {"ok": True, "status": "paid", "payment_id": payment.id, "duplicate": True}
    if payment.status != "created":
        raise HTTPException(status.HTTP_409_CONFLICT, "Payment is not available for verification")

    if settings.razorpay_key_secret:
        expected = hmac.new(
            settings.razorpay_key_secret.encode(),
            f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, payload.razorpay_signature):
            payment.status = "failed"
            db.commit()
            raise HTTPException(400, "Signature verification failed")

    # Browser callbacks prove possession of the Razorpay order but not capture.
    # When live keys are configured, verify the payment and order server-side.
    # Test mode remains usable locally without contacting Razorpay.
    if settings.razorpay_key_secret:
        client = _rzp()
        try:
            captured = client.payment.fetch(payload.razorpay_payment_id)
            order_amount = client.order.fetch(payment.razorpay_order_id).get("amount")
        except Exception as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Unable to verify payment with Razorpay") from exc
        if captured.get("status") != "captured" or captured.get("order_id") != payment.razorpay_order_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment has not been captured")
        if int(captured.get("amount", -1)) != int(round(payment.amount * 100)) or order_amount != int(round(payment.amount * 100)):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment amount does not match order")

    payment.razorpay_payment_id = payload.razorpay_payment_id
    payment.razorpay_signature = payload.razorpay_signature
    settle_paid_payment(db, payment)

    # Order payment confirmed -> release order to kitchen/waiters
    if payment.kind == "order":
        try:
            from app.models.models import Order
            meta = json.loads(payment.metadata_json or "{}")
            order = db.get(Order, meta.get("order_id", ""))
            if order and order.status == "awaiting_payment":
                order.status = "placed"
                from app.services.stock import deduct_stock
                deduct_stock(db, order)
                from app.services.notify import notify_business_members
                where = f" · {order.table_label}" if order.table_label else ""
                notify_business_members(order.business_id, "order",
                                        f"Paid order {order.order_number}{where}",
                                        f"₹{order.total_amount} · paid, ready to prepare",
                                        roles=["owner", "manager", "kitchen", "waiter", "cashier"])
        except Exception:  # noqa: BLE001
            pass

    db.commit()
    return {"ok": True, "status": "paid", "payment_id": payment.id}


@router.post("/upi/claim")
def claim_upi_payment(payload: UpiClaimIn, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """Customer says they paid via direct UPI. Marks the payment 'claimed';
    a company admin confirms receipt before the subscription activates."""
    payment = db.get(Payment, payload.payment_id)
    if not payment or payment.payer_user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found")
    meta = json.loads(payment.metadata_json or "{}")
    if meta.get("method") != "upi":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Not a UPI payment")
    if payment.status == "paid":
        return {"ok": True, "status": "paid", "payment_id": payment.id, "duplicate": True}
    if payment.status == "claimed":
        return {"ok": True, "status": "claimed", "payment_id": payment.id}
    if payment.status != "created":
        raise HTTPException(status.HTTP_409_CONFLICT, "Payment is not claimable")
    payment.status = "claimed"
    db.commit()
    return {"ok": True, "status": "claimed", "payment_id": payment.id}


@router.post("/webhook")
async def razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    sig = request.headers.get("x-razorpay-signature", "")
    if settings.razorpay_webhook_secret:
        expected = hmac.new(settings.razorpay_webhook_secret.encode(), body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, sig):
            raise HTTPException(400, "Invalid webhook signature")
    event = json.loads(body or b"{}")
    # Handle subscription.charged / payment.captured etc. — extend as needed.
    return {"ok": True, "event": event.get("event")}
