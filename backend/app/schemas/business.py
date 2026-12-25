from datetime import datetime

from pydantic import BaseModel, Field


# ---------- Categories / Plans ----------
class CategoryIn(BaseModel):
    name: str
    slug: str
    description: str | None = None
    icon: str | None = None
    is_active: bool = True


class CategoryOut(CategoryIn):
    id: str
    model_config = {"from_attributes": True}


class PlanIn(BaseModel):
    name: str
    slug: str
    description: str | None = None
    monthly_price: float = 0
    annual_price: float = 0
    currency: str = "INR"
    trial_days: int = 30
    max_employees: int = 5
    features: str | None = None
    is_active: bool = True


class PlanOut(PlanIn):
    id: str
    model_config = {"from_attributes": True}


# ---------- Business ----------
class BusinessRegisterIn(BaseModel):
    business_name: str
    category_slug: str
    owner_name: str
    email: str
    password: str = Field(min_length=8)
    phone: str = Field(min_length=8, max_length=20)


class BusinessUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    tagline: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    logo_url: str | None = Field(default=None, max_length=500)
    cover_url: str | None = Field(default=None, max_length=500)
    phone: str | None = Field(default=None, max_length=32)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    opening_hours: str | None = Field(default=None, max_length=4000)
    website_theme: str | None = Field(default=None, max_length=64)
    upi_vpa: str | None = Field(default=None, max_length=120, pattern=r"^[^@\s]+@[^@\s]+$")
    upi_payee_name: str | None = Field(default=None, max_length=200)


class SubscriptionCheckoutIn(BaseModel):
    plan_id: str = Field(min_length=1, max_length=32)
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")
    payment_method: str = Field(default="razorpay", pattern="^(razorpay|upi)$")


class BusinessOut(BaseModel):
    id: str
    name: str
    slug: str
    tagline: str | None
    description: str | None
    logo_url: str | None
    cover_url: str | None
    phone: str | None
    email: str | None
    address: str | None
    city: str | None
    state: str | None
    country: str | None
    latitude: float | None
    longitude: float | None
    opening_hours: str | None
    upi_vpa: str | None = None
    upi_payee_name: str | None = None
    status: str
    is_verified: bool
    category_id: str
    category_name: str | None = None
    category_slug: str | None = None
    owner_id: str
    created_at: datetime

    model_config = {"from_attributes": True}


class BusinessStatusIn(BaseModel):
    status: str  # active | suspended | rejected | pending
    is_verified: bool | None = None


class BusinessDeleteIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=100)
    confirm: str = Field(pattern="^DELETE$")


class DemoDataDeleteIn(BaseModel):
    confirm: str = Field(pattern="^DELETE$")


# ---------- Employees ----------
class EmployeeCreateIn(BaseModel):
    email: str
    password: str = Field(min_length=8)
    full_name: str
    phone: str = Field(min_length=8, max_length=20)
    role: str  # key from BUSINESS_EMPLOYEE_ROLES


class CompanyEmployeeCreateIn(BaseModel):
    email: str
    password: str = Field(min_length=8)
    full_name: str
    phone: str = Field(min_length=8, max_length=20)
    department: str  # sales|support|finance|marketing|operations
    modules: str = ""  # comma-separated module keys; empty = department default


# ---------- Catalog ----------
class CatalogItemIn(BaseModel):
    kind: str = "product"
    name: str
    description: str | None = None
    price: float = 0
    currency: str = "INR"
    image_url: str | None = None
    stock: int | None = None
    prep_time_minutes: int | None = None
    is_available: bool = True
    attributes_json: str | None = None
    category_tag: str | None = None


class CatalogItemOut(CatalogItemIn):
    id: str
    business_id: str
    model_config = {"from_attributes": True}


# ---------- Orders / Bookings ----------
class OrderItemIn(BaseModel):
    catalog_item_id: str = Field(min_length=1, max_length=32)
    qty: int = Field(default=1, ge=1, le=100)


class OrderCreateIn(BaseModel):
    business_id: str = Field(min_length=1, max_length=32)
    items: list[OrderItemIn] = Field(min_length=1, max_length=100)
    notes: str | None = Field(default=None, max_length=500)
    table_code: str | None = Field(default=None, max_length=64)
    guests: int | None = Field(default=None, ge=1, le=100)
    payment_method: str = Field(default="online", pattern="^(online|upi|cash)$")


class OrderOut(BaseModel):
    id: str
    business_id: str
    customer_id: str
    order_number: str
    status: str
    total_amount: float
    items_json: str
    notes: str | None
    table_id: str | None = None
    table_label: str | None = None
    payment_claimed: bool = False
    guests: int | None = None
    payment_method: str = "online"
    customer_name: str | None = None
    customer_phone: str | None = None
    created_at: datetime
    model_config = {"from_attributes": True}


class DineTableIn(BaseModel):
    label: str
    seats: int = 4
    section: str | None = None
    is_active: bool = True


class DineTableOut(DineTableIn):
    id: str
    business_id: str
    qr_code: str | None = None
    model_config = {"from_attributes": True}


class BookingCreateIn(BaseModel):
    business_id: str
    catalog_item_id: str | None = None
    start_at: datetime
    end_at: datetime | None = None
    guests: int = 1
    notes: str | None = None


class BookingOut(BaseModel):
    id: str
    business_id: str
    customer_id: str
    catalog_item_id: str | None
    booking_number: str
    status: str
    start_at: datetime
    end_at: datetime | None
    guests: int
    total_amount: float
    notes: str | None
    customer_name: str | None = None
    customer_phone: str | None = None
    item_name: str | None = None
    created_at: datetime
    model_config = {"from_attributes": True}


class StatusUpdateIn(BaseModel):
    status: str = Field(min_length=1, max_length=32)


# ---------- Reviews ----------
class ReviewCreateIn(BaseModel):
    business_id: str
    rating: int = Field(ge=1, le=5)
    title: str | None = None
    body: str


class ReviewOut(BaseModel):
    id: str
    business_id: str
    customer_id: str
    rating: int
    title: str | None
    body: str
    sentiment: str | None
    ai_reply: str | None
    is_visible: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# ---------- QR ----------
class QRCreateIn(BaseModel):
    target_type: str
    target_id: str | None = None
    label: str | None = None


class QROut(BaseModel):
    id: str
    business_id: str
    code: str
    target_type: str
    target_id: str | None
    label: str | None
    is_active: bool
    scan_count: int = 0
    last_scanned_at: datetime | None = None
    model_config = {"from_attributes": True}


# ---------- Notifications ----------
class NotificationOut(BaseModel):
    id: str
    kind: str
    title: str
    body: str | None
    is_read: bool
    created_at: datetime
    model_config = {"from_attributes": True}
