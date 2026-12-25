"""Seed the database: super admin, business categories, subscription plans,
and optional demo data. Run: python -m app.seed"""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import Base, SessionLocal, engine
from app.core.enums import AccountStatus, BusinessStatus, SubscriptionStatus, UserType
from app.core.phones import normalize_phone
from app.core.security import hash_password
from app.models.models import (
    Business, BusinessCategory, CatalogItem, Review, Subscription,
    SubscriptionPlan, User,
)

CATEGORIES = [
    ("Hotels & Lodges", "hotels", "Rooms, reservations, check-in/out, housekeeping", "hotel"),
    ("Restaurants & Cafes", "restaurants", "Menu, tables, orders, kitchen & waiter management", "restaurant"),
    ("Grocery Stores", "grocery", "Products, stock, inventory, billing & delivery", "grocery"),
    ("Retail Shops", "retail", "Products, variants, sales, returns & inventory", "retail"),
    ("Salons", "salons", "Services, appointments, stylists & billing", "salon"),
    ("Gyms", "gyms", "Memberships, trainers, attendance & renewals", "gym"),
    ("Clinics", "clinics", "Doctors, appointments, reception & billing", "clinic"),
    ("Coaching Centres", "coaching", "Courses, batches, students & fees", "coaching"),
]

PLANS = [
    ("Starter", "starter", "For small businesses getting started", 499, 4990, 30, 3,
     ["Public business page", "QR codes", "Basic analytics"]),
    ("Growth", "growth", "For growing businesses", 999, 9990, 30, 10,
     ["Everything in Starter", "Orders & bookings", "Employee accounts", "AI review insights"]),
    ("Pro", "pro", "For multi-location businesses", 1999, 19990, 30, 50,
     ["Everything in Growth", "Priority support", "Advanced reports", "Custom domain"]),
]


IMG = "https://images.unsplash.com/{}?w=1200&q=80&auto=format&fit=crop"

DEMO_BUSINESSES = [
    {
        "name": "Spice Route Kitchen", "slug": "spice-route-kitchen", "cat": "restaurants",
        "city": "Mumbai", "tagline": "Authentic North Indian & Mughlai cuisine",
        "desc": "Family restaurant serving butter chicken, biryanis and tandoori specials since 2010.",
        "cover": "photo-1517248135467-4c7edcad34c4", "logo": "photo-1565299624946-b28f40a0ae38",
        "phone": "+91 98200 11223", "email": "hello@spiceroute.in",
        "items": [
            ("menu_item", "Butter Chicken", 345, 40, "Creamy tomato curry with tandoori chicken"),
            ("menu_item", "Paneer Tikka", 299, 30, "Char-grilled cottage cheese"),
            ("menu_item", "Veg Biryani", 249, 25, "Fragrant basmati with seasonal veggies"),
            ("menu_item", "Garlic Naan", 59, 100, "Tandoor-baked bread"),
        ],
    },
    {
        "name": "The Grand Palm Hotel", "slug": "grand-palm-hotel", "cat": "hotels",
        "city": "Goa", "tagline": "Beachside boutique hotel & resort",
        "desc": "15 rooms, sea view, rooftop restaurant and free breakfast.",
        "cover": "photo-1566073771259-6a8506099945", "logo": "photo-1582719508461-905c673771fd",
        "phone": "+91 83200 44556", "email": "stay@grandpalm.com",
        "items": [
            ("room", "Deluxe Sea View Room", 3999, 8, "Queen bed, balcony, sea view, breakfast"),
            ("room", "Standard Garden Room", 2499, 7, "Double bed, garden view"),
        ],
    },
    {
        "name": "FreshMart Grocery", "slug": "freshmart-grocery", "cat": "grocery",
        "city": "Bangalore", "tagline": "Fresh groceries delivered in 30 minutes",
        "desc": "Daily essentials, fresh produce and household staples.",
        "cover": "photo-1542838132-92c53300491e", "logo": "photo-1578916171728-46686eac8d58",
        "phone": "+91 98450 77889", "email": "orders@freshmart.in",
        "items": [
            ("product", "Basmati Rice 5kg", 549, 60, "Premium long grain"),
            ("product", "Farm Eggs 12 pc", 84, 200, "Free range"),
            ("product", "Cold-Pressed Oil 1L", 289, 80, ""),
        ],
    },
    {
        "name": "Style & Co Salon", "slug": "style-co-salon", "cat": "salons",
        "city": "Delhi", "tagline": "Premium hair & beauty studio",
        "desc": "Trichologists, colourists and spa therapists.",
        "cover": "photo-1560066984-138dadb4c035", "logo": "photo-1522337660859-02fbefca4702",
        "phone": "+91 98110 22334", "email": "book@styleco.in",
        "items": [
            ("service", "Haircut & Styling", 599, None, "45 min with senior stylist"),
            ("service", "Keratin Treatment", 3499, None, "Frizz-free smooth hair"),
            ("service", "Manicure & Pedicure", 899, None, ""),
        ],
    },
    {
        "name": "IronWorks Gym", "slug": "ironworks-gym", "cat": "gyms",
        "city": "Hyderabad", "tagline": "24/7 premium fitness centre",
        "desc": "Cardio, weights, CrossFit zone and personal training.",
        "cover": "photo-1534438327276-14e5300c3a48", "logo": "photo-1571019613454-1cb2f99b2d8b",
        "phone": "+91 99481 66770", "email": "join@ironworks.in",
        "items": [
            ("membership", "Monthly Membership", 1499, None, "All access"),
            ("membership", "Quarterly Membership", 3999, None, "Save 10%"),
            ("service", "Personal Training (10 sessions)", 4999, None, "Certified trainer"),
        ],
    },
    {
        "name": "BrightSmile Dental Clinic", "slug": "brightsmile-clinic", "cat": "clinics",
        "city": "Pune", "tagline": "Modern dentistry & ortho care",
        "desc": "Root canals, braces, implants and cosmetic dentistry.",
        "cover": "photo-1629909613654-28e377c37b09", "logo": "photo-1606811841689-23dfddce3e95",
        "phone": "+91 98220 33445", "email": "care@brightsmile.in",
        "items": [
            ("service", "Consultation", 500, None, "General dental exam"),
            ("service", "Teeth Cleaning", 1200, None, "Scaling & polishing"),
            ("service", "Braces Consultation", 300, None, "Ortho assessment"),
        ],
    },
]


def seed_demo(db):
    """Demo businesses so discovery looks alive. Idempotent by slug."""
    from app.models.models import QRCode, Review
    now = datetime.utcnow()
    for i, d in enumerate(DEMO_BUSINESSES):
        if db.query(Business).filter(Business.slug == d["slug"]).first():
            continue
        owner = User(
            email=f"owner@{d['slug']}.com", hashed_password=hash_password("password123"),
            full_name=f"{d['name']} Owner", phone=normalize_phone(d["phone"]),
            user_type=UserType.BUSINESS_OWNER, is_demo=True,
            role="owner", status=AccountStatus.ACTIVE,
        )
        db.add(owner); db.flush()
        cat = db.query(BusinessCategory).filter(BusinessCategory.slug == d["cat"]).first()
        biz = Business(
            owner_id=owner.id, category_id=cat.id, name=d["name"], slug=d["slug"],
            tagline=d["tagline"], description=d["desc"], city=d["city"],
            phone=d["phone"], email=d["email"],
            cover_url=IMG.format(d["cover"]), logo_url=IMG.format(d["logo"]),
            status=BusinessStatus.ACTIVE, is_verified=True, is_demo=True,
        )
        db.add(biz); db.flush()
        owner.business_id = biz.id
        plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == "growth").first()
        if plan:
            db.add(Subscription(
                business_id=biz.id, plan_id=plan.id, status=SubscriptionStatus.ACTIVE,
                billing_cycle="monthly", current_period_start=now,
                current_period_end=now + timedelta(days=365),
            ))
        for kind, name, price, stock, desc in d["items"]:
            db.add(CatalogItem(business_id=biz.id, kind=kind, name=name, price=price,
                               stock=stock, description=desc))
        db.add(QRCode(business_id=biz.id, code=f"{d['slug'][:8].upper()}01", target_type="business"))
        # a sample review
        cust = db.query(User).filter(User.email == "customer@test.com").first()
        if not cust:
            cust = User(email="customer@test.com", hashed_password=hash_password("password123"),
                        full_name="Demo Customer", phone=normalize_phone("+91 90000 00001"),
                        user_type=UserType.PERSON, is_demo=True,
                        status=AccountStatus.ACTIVE)
            db.add(cust); db.flush()
        else:
            cust.is_demo = True
            if not cust.phone:
                cust.phone = normalize_phone("+91 90000 00001")
        db.add(Review(business_id=biz.id, customer_id=cust.id, rating=4 + (i % 2),
                      title="Great experience", body=f"Really enjoyed {d['name']}. Would recommend!",
                      sentiment="positive", is_visible=True))
        print(f"Seeded demo business: {d['name']}")


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Super admin
        if not db.query(User).filter(User.email == "admin@platform.com").first():
            db.add(User(
                email="admin@platform.com", hashed_password=hash_password("Admin@123"),
                full_name="Platform Super Admin", user_type=UserType.COMPANY_ADMIN,
                role="superadmin", status=AccountStatus.ACTIVE, is_super_admin=True,
            ))
            print("Created super admin: admin@platform.com / Admin@123")

        for name, slug, desc, icon in CATEGORIES:
            if not db.query(BusinessCategory).filter(BusinessCategory.slug == slug).first():
                db.add(BusinessCategory(name=name, slug=slug, description=desc, icon=icon))

        for name, slug, desc, mp, ap, td, me, feats in PLANS:
            if not db.query(SubscriptionPlan).filter(SubscriptionPlan.slug == slug).first():
                import json
                db.add(SubscriptionPlan(
                    name=name, slug=slug, description=desc, monthly_price=mp,
                    annual_price=ap, trial_days=td, max_employees=me,
                    features=json.dumps(feats),
                ))

        db.commit()
        if os.environ.get("SEED_DEMO", "true").lower() != "false":
            seed_demo(db)
        db.commit()
        print("Seed complete: admin, categories, plans, demo businesses")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
