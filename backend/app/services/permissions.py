# Module-level permission map: employee role -> allowed module keys.
# Super admin assigns modules to company employees via User.role + a
# per-employee module list stored on the user record's role field
# (format: "dept:module1,module2").

COMPANY_MODULES = {
    "dashboard", "businesses", "categories", "plans", "employees",
    "payments", "invoices", "reports", "analytics", "ai_insights",
}

BUSINESS_MODULES = {
    "dashboard", "catalog", "orders", "bookings", "inventory",
    "customers", "employees", "qr_codes", "reviews", "analytics",
    "subscription", "rooms", "menu", "tables", "housekeeping",
    "memberships", "attendance", "batches", "doctors",
}

ROLE_MODULES: dict[str, set[str]] = {
    "owner": BUSINESS_MODULES,
    "manager": BUSINESS_MODULES - {"subscription"},
    "waiter": {"dashboard", "orders", "tables"},
    "kitchen": {"dashboard", "orders"},
    "receptionist": {"dashboard", "bookings", "rooms", "customers"},
    "housekeeping": {"dashboard", "rooms", "housekeeping"},
    "cashier": {"dashboard", "orders", "bookings", "payments" if "payments" in BUSINESS_MODULES else "orders"},
    "stylist": {"dashboard", "bookings", "catalog"},
    "trainer": {"dashboard", "memberships", "attendance", "customers"},
    "staff": {"dashboard", "orders", "bookings"},
}


def employee_modules(role: str) -> set[str]:
    """Parse 'dept:mod1,mod2' or plain role key into module set."""
    if ":" in role:
        _, mods = role.split(":", 1)
        return set(m.strip() for m in mods.split(",") if m.strip())
    return ROLE_MODULES.get(role, {"dashboard"})
