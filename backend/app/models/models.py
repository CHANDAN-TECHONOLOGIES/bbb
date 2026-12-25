import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean, DateTime, Enum as SAEnum, Float, ForeignKey, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.enums import (
    AccountStatus, BusinessStatus, SubscriptionStatus, UserType,
)


def new_id() -> str:
    return uuid.uuid4().hex


def utcnow() -> datetime:
    return datetime.utcnow()


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class User(Base, TimestampMixin):
    """Single identity table for all portals. Portal access is derived
    from user_type + role + business_id."""
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True, unique=True, index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    user_type: Mapped[UserType] = mapped_column(SAEnum(UserType), index=True)
    role: Mapped[str] = mapped_column(String(64), default="")  # department/employee role key
    status: Mapped[AccountStatus] = mapped_column(SAEnum(AccountStatus), default=AccountStatus.PENDING)

    business_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("businesses.id"), nullable=True, index=True)
    is_super_admin: Mapped[bool] = mapped_column(Boolean, default=False)

    business: Mapped["Business"] = relationship(back_populates="members", foreign_keys=[business_id])


class RefreshToken(Base):
    """Long-lived mobile/session token. Only the SHA-256 hash is stored."""
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class BusinessCategory(Base, TimestampMixin):
    __tablename__ = "business_categories"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120), unique=True)          # e.g. "Restaurant"
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    icon: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    businesses: Mapped[list["Business"]] = relationship(back_populates="category")


class SubscriptionPlan(Base, TimestampMixin):
    __tablename__ = "subscription_plans"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))                        # Basic, Pro, Enterprise
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    monthly_price: Mapped[float] = mapped_column(Float, default=0.0)
    annual_price: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    trial_days: Mapped[int] = mapped_column(Integer, default=30)
    max_employees: Mapped[int] = mapped_column(Integer, default=5)
    features: Mapped[str | None] = mapped_column(Text, nullable=True)     # JSON list
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Business(Base, TimestampMixin):
    __tablename__ = "businesses"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    category_id: Mapped[str] = mapped_column(String(32), ForeignKey("business_categories.id"), index=True)

    name: Mapped[str] = mapped_column(String(200), index=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    tagline: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    cover_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    website_theme: Mapped[str | None] = mapped_column(String(64), nullable=True)  # per-category theme key

    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    state: Mapped[str | None] = mapped_column(String(120), nullable=True)
    country: Mapped[str | None] = mapped_column(String(120), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)

    opening_hours: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON
    upi_vpa: Mapped[str | None] = mapped_column(String(120), nullable=True)        # e.g. shop@okaxis
    upi_payee_name: Mapped[str | None] = mapped_column(String(200), nullable=True) # shown on UPI QR
    status: Mapped[BusinessStatus] = mapped_column(SAEnum(BusinessStatus), default=BusinessStatus.PENDING, index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    members: Mapped[list[User]] = relationship(back_populates="business", foreign_keys=[User.business_id])
    category: Mapped[BusinessCategory] = relationship(back_populates="businesses")
    owner: Mapped[User] = relationship(foreign_keys=[owner_id])
    subscription: Mapped["Subscription"] = relationship(back_populates="business", uselist=False)


class Subscription(Base, TimestampMixin):
    __tablename__ = "subscriptions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), unique=True, index=True)
    plan_id: Mapped[str] = mapped_column(String(32), ForeignKey("subscription_plans.id"))

    status: Mapped[SubscriptionStatus] = mapped_column(SAEnum(SubscriptionStatus), default=SubscriptionStatus.TRIALING)
    billing_cycle: Mapped[str] = mapped_column(String(16), default="monthly")  # monthly | annual
    current_period_start: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    current_period_end: Mapped[datetime] = mapped_column(DateTime)
    trial_ends_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    razorpay_subscription_id: Mapped[str | None] = mapped_column(String(120), nullable=True)

    business: Mapped[Business] = relationship(back_populates="subscription")
    plan: Mapped[SubscriptionPlan] = relationship()


class Payment(Base, TimestampMixin):
    """Unified payment record: platform subscription payments AND
    business customer payments (orders/bookings)."""
    __tablename__ = "payments"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    payer_user_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("users.id"), nullable=True, index=True)
    business_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("businesses.id"), nullable=True, index=True)

    kind: Mapped[str] = mapped_column(String(32), index=True)   # subscription | order | booking | invoice
    amount: Mapped[float] = mapped_column(Float)
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    status: Mapped[str] = mapped_column(String(32), default="created", index=True)  # created|paid|failed|refunded

    razorpay_order_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    razorpay_signature: Mapped[str | None] = mapped_column(String(255), nullable=True)

    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    metadata_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class Invoice(Base, TimestampMixin):
    __tablename__ = "invoices"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    payment_id: Mapped[str] = mapped_column(String(32), ForeignKey("payments.id"), index=True)
    number: Mapped[str] = mapped_column(String(60), unique=True)
    amount: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(32), default="issued")


class CatalogItem(Base, TimestampMixin):
    """Generic product/service/menu-item table used by every business
    category (products, menu items, rooms-as-services, classes, etc.)."""
    __tablename__ = "catalog_items"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32), default="product")  # product|service|room|menu_item|membership|course
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    stock: Mapped[int | None] = mapped_column(Integer, nullable=True)
    prep_time_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)  # ETA building block
    is_available: Mapped[bool] = mapped_column(Boolean, default=True)
    attributes_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # variants, sizes, etc.
    category_tag: Mapped[str | None] = mapped_column(String(80), nullable=True)


class DineTable(Base, TimestampMixin):
    """Physical table/seat with its own QR code (restaurants, hotels,
    cafes). One active order per table at a time."""
    __tablename__ = "dine_tables"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    label: Mapped[str] = mapped_column(String(80))          # e.g. "Table 4", "Seat A2"
    seats: Mapped[int] = mapped_column(Integer, default=4)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    section: Mapped[str | None] = mapped_column(String(80), nullable=True)  # e.g. "Patio", "AC"


class Order(Base, TimestampMixin):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    customer_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    order_number: Mapped[str] = mapped_column(String(40), unique=True)
    status: Mapped[str] = mapped_column(String(32), default="placed", index=True)
    # awaiting_payment -> placed -> confirmed -> preparing -> ready -> completed
    total_amount: Mapped[float] = mapped_column(Float, default=0.0)
    items_json: Mapped[str] = mapped_column(Text)   # [{catalog_item_id, name, qty, price}]
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # QR table ordering
    table_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("dine_tables.id"), nullable=True, index=True)
    table_label: Mapped[str | None] = mapped_column(String(80), nullable=True)
    payment_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("payments.id"), nullable=True)
    payment_claimed: Mapped[bool] = mapped_column(Boolean, default=False)   # customer says "I paid" (UPI)
    stock_deducted: Mapped[bool] = mapped_column(Boolean, default=False)     # stock taken on 'placed'
    guests: Mapped[int | None] = mapped_column(Integer, nullable=True)       # party size at the table
    payment_method: Mapped[str] = mapped_column(String(16), default="online")  # online | upi | cash


class Booking(Base, TimestampMixin):
    __tablename__ = "bookings"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    customer_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    catalog_item_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("catalog_items.id"), nullable=True)
    booking_number: Mapped[str] = mapped_column(String(40), unique=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)  # pending|confirmed|checked_in|completed|cancelled|no_show
    start_at: Mapped[datetime] = mapped_column(DateTime)
    end_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    guests: Mapped[int] = mapped_column(Integer, default=1)
    total_amount: Mapped[float] = mapped_column(Float, default=0.0)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)


class Review(Base, TimestampMixin):
    __tablename__ = "reviews"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    customer_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    rating: Mapped[int] = mapped_column(Integer)  # 1-5
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    body: Mapped[str] = mapped_column(Text)
    sentiment: Mapped[str | None] = mapped_column(String(32), nullable=True)  # positive|neutral|negative (AI)
    ai_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True)

    __table_args__ = (UniqueConstraint("business_id", "customer_id", name="uq_review_business_customer"),)


class QRCode(Base, TimestampMixin):
    """Dynamic QR codes: businesses, employees, tables, rooms, products,
    services, attendance check-ins."""
    __tablename__ = "qr_codes"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)   # short public code
    target_type: Mapped[str] = mapped_column(String(32))  # business|table|room|product|service|employee|attendance
    target_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    scan_count: Mapped[int] = mapped_column(Integer, default=0)
    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Favorite(Base):
    __tablename__ = "favorites"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    business_id: Mapped[str] = mapped_column(String(32), ForeignKey("businesses.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    __table_args__ = (UniqueConstraint("user_id", "business_id", name="uq_favorite_user_business"),)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), index=True)
    business_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("businesses.id"), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(64))           # order|booking|payment|task|system
    title: Mapped[str] = mapped_column(String(255))
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    actor_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(120), index=True)
    entity_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
