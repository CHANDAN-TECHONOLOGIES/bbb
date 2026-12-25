import os
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Multi-Business SaaS Platform"
    secret_key: str = "change-me-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24
    refresh_token_expire_days: int = 30

    # Defaults to local SQLite for dev; set DATABASE_URL to a Postgres DSN in prod.
    database_url: str = "sqlite:///./app.db"

    default_trial_days: int = 30

    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-1.5-flash"

    frontend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://localhost:4173"
    environment: str = "development"
    log_level: str = "INFO"

    # Public base URL encoded inside QR codes. For phone scanning on the
    # same Wi-Fi, set e.g. PUBLIC_BASE_URL=http://192.168.1.10:5173
    public_base_url: str = ""

    # Company UPI for direct subscription payments (no gateway fee).
    company_upi_vpa: str = ""
    company_upi_payee_name: str = "BizPlatform"


@lru_cache
def get_settings() -> Settings:
    return Settings()


def cors_origin_list() -> list[str]:
    configured = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
    return list(dict.fromkeys([settings.frontend_url, *configured]))


settings = get_settings()
if settings.environment.lower() == "production" and settings.secret_key == "change-me-in-production":
    raise RuntimeError("SECRET_KEY must be set to a strong unique value in production")
if settings.environment.lower() == "production" and "sqlite" in settings.database_url.lower():
    raise RuntimeError("DATABASE_URL must use PostgreSQL in production")
