"""add demo flags and unique user phone

Revision ID: b8c9d0e1f2a3
Revises: 9e508bf1f031
Create Date: 2026-12-22 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

# revision identifiers, used by Alembic.
revision: str = 'b8c9d0e1f2a3'
down_revision: Union[str, None] = '9e508bf1f031'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEMO_BUSINESS_SLUGS = [
    "spice-route-kitchen", "grand-palm-hotel", "freshmart-grocery",
    "style-co-salon", "ironworks-gym", "brightsmile-clinic",
]
DEMO_USER_EMAILS = [
    "customer@test.com",
    *[f"owner@{slug}.com" for slug in DEMO_BUSINESS_SLUGS],
]


def _columns(insp, table: str) -> set[str]:
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    # Columns may already exist when the baseline create_all ran on a fresh DB.
    for table in ("users", "businesses"):
        if "is_demo" not in _columns(insp, table):
            op.add_column(
                table,
                sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false()),
            )

    slugs = ", ".join(f"'{s}'" for s in DEMO_BUSINESS_SLUGS)
    emails = ", ".join(f"'{e}'" for e in DEMO_USER_EMAILS)
    op.execute(sa.text(f"UPDATE businesses SET is_demo = true WHERE slug IN ({slugs})"))
    op.execute(sa.text(f"UPDATE users SET is_demo = true WHERE email IN ({emails})"))

    # Normalize stored phone numbers so the unique index compares canonical values.
    from app.core.phones import normalize_phone

    rows = bind.execute(
        sa.text("SELECT id, phone FROM users WHERE phone IS NOT NULL")
    ).fetchall()
    for user_id, phone in rows:
        try:
            normalized = normalize_phone(phone, strict=True)
        except ValueError:
            normalized = None
        if normalized != phone:
            bind.execute(
                sa.text("UPDATE users SET phone = :phone WHERE id = :id"),
                {"phone": normalized, "id": user_id},
            )

    # If legacy data contains the same number twice, keep the oldest account's
    # phone and clear the duplicates (email login still works for them).
    dupes = bind.execute(
        sa.text(
            "SELECT phone FROM users WHERE phone IS NOT NULL "
            "GROUP BY phone HAVING COUNT(*) > 1"
        )
    ).fetchall()
    for (phone,) in dupes:
        ids = [
            r[0]
            for r in bind.execute(
                sa.text(
                    "SELECT id FROM users WHERE phone = :phone "
                    "ORDER BY created_at ASC, id ASC"
                ),
                {"phone": phone},
            ).fetchall()
        ]
        for user_id in ids[1:]:
            bind.execute(
                sa.text("UPDATE users SET phone = NULL WHERE id = :id"),
                {"id": user_id},
            )

    insp = inspect(bind)
    indexes = insp.get_indexes("users")
    constraints = insp.get_unique_constraints("users")
    has_unique_phone = any(
        "phone" in (idx.get("column_names") or []) and idx.get("unique")
        for idx in indexes
    ) or any("phone" in (c.get("column_names") or []) for c in constraints)
    if not has_unique_phone:
        for idx in indexes:
            if "phone" in (idx.get("column_names") or []) and not idx.get("unique"):
                op.drop_index(idx["name"], table_name="users")
        op.create_index("ix_users_phone", "users", ["phone"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    for idx in insp.get_indexes("users"):
        if idx.get("unique") and "phone" in (idx.get("column_names") or []):
            op.drop_index(idx["name"], table_name="users")
    for table in ("users", "businesses"):
        if "is_demo" in _columns(insp, table):
            op.drop_column(table, "is_demo")
