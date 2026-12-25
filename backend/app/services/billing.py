"""Shared payment settlement logic: invoice issuance + subscription activation.
Used by Razorpay verification and manual UPI confirmation."""
import json
import secrets
from datetime import datetime, timedelta

from app.core.enums import SubscriptionStatus
from app.models.models import Invoice, Payment, Subscription


def settle_paid_payment(db, payment: Payment) -> None:
    """Mark a payment paid, issue its invoice and activate any linked
    subscription. Caller is responsible for commit/flush."""
    payment.status = "paid"

    inv_count = db.query(Invoice).count()
    db.add(Invoice(
        payment_id=payment.id,
        number=f"INV-{datetime.utcnow().year}-{inv_count + 1:05d}-{secrets.token_hex(2).upper()}",
        amount=payment.amount, status="issued",
    ))

    if payment.kind == "subscription":
        try:
            meta = json.loads(payment.metadata_json or "{}")
            sub = db.get(Subscription, meta.get("subscription_id", ""))
            if sub:
                cycle_days = 365 if meta.get("billing_cycle") == "annual" else 30
                now = datetime.utcnow()
                start = sub.current_period_end if sub.current_period_end and sub.current_period_end > now else now
                sub.status = SubscriptionStatus.ACTIVE
                sub.current_period_start = start
                sub.current_period_end = start + timedelta(days=cycle_days)
        except Exception:  # noqa: BLE001
            pass
