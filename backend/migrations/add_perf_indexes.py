"""Reversible performance index migration script.

Usage:
  Upgrade:   python -m migrations.add_perf_indexes
  Rollback:  python -m migrations.add_perf_indexes --downgrade

Never drops or modifies tables, columns, or row data.
"""
import argparse
from sqlalchemy import text
from database import engine

PERF_INDEXES = [
    (
        "ix_consolidated_tx_created_at",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_tx_created_at ON consolidated_transactions (created_at)",
    ),
    (
        "ix_users_role_active",
        "CREATE INDEX IF NOT EXISTS ix_users_role_active ON users (role, is_active)",
    ),
    (
        "ix_businesses_mgr_archived",
        "CREATE INDEX IF NOT EXISTS ix_businesses_mgr_archived ON businesses (manager_id, is_archived)",
    ),
]


def upgrade(target_engine=engine) -> list[str]:
    applied: list[str] = []
    with target_engine.begin() as conn:
        for name, ddl in PERF_INDEXES:
            conn.execute(text(ddl))
            applied.append(name)
    return applied


def downgrade(target_engine=engine) -> list[str]:
    dropped: list[str] = []
    with target_engine.begin() as conn:
        for name, _ in PERF_INDEXES:
            conn.execute(text(f"DROP INDEX IF EXISTS {name}"))
            dropped.append(name)
    return dropped


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Apply or roll back performance indexes.")
    parser.add_argument("--downgrade", action="store_true", help="Drop added performance indexes.")
    args = parser.parse_args()
    if args.downgrade:
        res = downgrade()
        print(f"Rolled back indexes: {res}")
    else:
        res = upgrade()
        print(f"Applied indexes: {res}")
