"""Additive database migrations for the Offer Letter Generator feature.

All migrations are strictly additive (nullable columns, new sequence table,
and partial unique index on non-null offer letter numbers) so existing rows
and down-level readers are unaffected.

Safe Rollback SQL (PostgreSQL / SQLite):
    DROP INDEX IF EXISTS uq_offer_letter_requests_offer_letter_number;
    DROP TABLE IF EXISTS offer_letter_sequences;
    ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_error;
    ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_recipients;
    ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_sent_at;
    ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS issued_at;
"""

import logging
from sqlalchemy import text
from sqlalchemy.engine import Engine

logger = logging.getLogger("offer_letter_migrations")

ROLLBACK_SQL = """
DROP INDEX IF EXISTS uq_offer_letter_requests_offer_letter_number;
DROP TABLE IF EXISTS offer_letter_sequences;
ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_error;
ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_recipients;
ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS email_sent_at;
ALTER TABLE offer_letter_requests DROP COLUMN IF EXISTS issued_at;
""".strip()

ADDITIVE_COLUMNS: tuple[tuple[str, str, str], ...] = (
    ("issued_at", "TIMESTAMP", "DATETIME"),
    ("email_sent_at", "TIMESTAMP", "DATETIME"),
    ("email_recipients", "TEXT", "TEXT"),
    ("email_error", "TEXT", "TEXT"),
)


def run_offer_letter_migrations(engine: Engine) -> None:
    """Apply idempotent additive schema changes for offer letter generation."""
    dialect = engine.dialect.name
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS offer_letter_sequences (
                    year INTEGER PRIMARY KEY,
                    last_seq INTEGER NOT NULL DEFAULT 0
                )
                """
            )
        )

        if dialect == "sqlite":
            cols = {
                row[1]
                for row in conn.execute(
                    text("PRAGMA table_info(offer_letter_requests)")
                ).fetchall()
            }
            for col_name, _pg_type, sqlite_type in ADDITIVE_COLUMNS:
                if col_name not in cols:
                    conn.execute(
                        text(
                            f"ALTER TABLE offer_letter_requests "
                            f"ADD COLUMN {col_name} {sqlite_type}"
                        )
                    )
        else:
            for col_name, pg_type, _sqlite_type in ADDITIVE_COLUMNS:
                conn.execute(
                    text(
                        f"ALTER TABLE offer_letter_requests "
                        f"ADD COLUMN IF NOT EXISTS {col_name} {pg_type}"
                    )
                )

    # Create the unique index in a dedicated transaction so a pre-existing
    # legacy anomaly logs clearly without aborting column creation.
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS "
                    "uq_offer_letter_requests_offer_letter_number "
                    "ON offer_letter_requests (offer_letter_number) "
                    "WHERE offer_letter_number IS NOT NULL"
                )
            )
    except Exception as exc:
        logger.warning(
            "Could not ensure unique index on offer_letter_number: %s", exc
        )
