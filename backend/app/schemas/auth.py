from pydantic import BaseModel, EmailStr, Field

from app.core.enums import UserType


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    full_name: str
    phone: str = Field(min_length=8, max_length=20)
    user_type: UserType


class LoginIn(BaseModel):
    # Accepts either an email address or a phone number.
    email: str = Field(min_length=3, max_length=255)
    password: str
    # Which portal the user is signing into: "admin" | "business" | "customer".
    # Enforced server-side so credentials can't cross portals.
    portal: str | None = None


class UpdateMeIn(BaseModel):
    full_name: str | None = None
    phone: str | None = None


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=255)


class LogoutIn(BaseModel):
    refresh_token: str | None = Field(default=None, max_length=255)


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    phone: str | None
    user_type: UserType
    role: str
    status: str
    business_id: str | None
    is_super_admin: bool

    model_config = {"from_attributes": True}


class MeOut(UserOut):
    pass


TokenOut.model_rebuild()
