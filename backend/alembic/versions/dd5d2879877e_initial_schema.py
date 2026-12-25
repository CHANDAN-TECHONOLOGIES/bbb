"""initial schema

Revision ID: dd5d2879877e
Revises:
Create Date: 2026-12-21 21:27:50.421954

"""
from typing import Sequence, Union

from alembic import op

from app.core.database import Base
import app.models.models  # noqa: F401 - register all tables

# revision identifiers, used by Alembic.
revision: str = 'dd5d2879877e'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# refresh_tokens is introduced by the next revision so this baseline can be
# applied to the existing stamped database without recreating that table.
BASELINE_EXCLUDE = {"refresh_tokens"}


def _baseline_tables():
    return [t for t in Base.metadata.sorted_tables if t.name not in BASELINE_EXCLUDE]


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind(), tables=_baseline_tables())


def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind(), tables=_baseline_tables())
