import os

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
# Serverless (Vercel) reuses warm containers unpredictably — a fresh connection
# per request avoids exhausting the Postgres connection pool.
pool_kwargs = {"poolclass": NullPool} if os.environ.get("VERCEL") else {}
engine = create_engine(settings.database_url, connect_args=connect_args,
                       pool_pre_ping=True, **pool_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
