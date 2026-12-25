from enum import Enum


class UserType(str, Enum):
    COMPANY_ADMIN = "company_admin"          # platform super admin
    COMPANY_EMPLOYEE = "company_employee"    # platform staff
    BUSINESS_OWNER = "business_owner"
    BUSINESS_EMPLOYEE = "business_employee"
    PERSON = "person"                        # public customer


class AccountStatus(str, Enum):
    PENDING = "pending"
    ACTIVE = "active"
    SUSPENDED = "suspended"
    REJECTED = "rejected"


class BusinessStatus(str, Enum):
    PENDING = "pending"
    ACTIVE = "active"
    SUSPENDED = "suspended"
    REJECTED = "rejected"


class SubscriptionStatus(str, Enum):
    TRIALING = "trialing"
    ACTIVE = "active"
    PAST_DUE = "past_due"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


# Role keys a business can assign to its employees. Each maps to a
# set of module permissions defined in services/permissions.py.
BUSINESS_EMPLOYEE_ROLES = {
    "owner": "Business Owner",
    "manager": "Manager",
    "waiter": "Waiter",
    "kitchen": "Kitchen Staff",
    "receptionist": "Receptionist",
    "housekeeping": "Housekeeping",
    "cashier": "Cashier",
    "stylist": "Stylist",
    "trainer": "Trainer",
    "staff": "Staff",
}

COMPANY_EMPLOYEE_DEPARTMENTS = {
    "sales": "Sales",
    "support": "Support",
    "finance": "Finance",
    "marketing": "Marketing",
    "operations": "Operations",
}
