"""Transactional business logic for Offer Letter numbering, status transitions, and notifications."""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.offer_letters.email_helpers import (
    send_offer_letter_correction_email,
    send_offer_letter_issued_email,
)
from app.offer_letters.models import OfferLetterRequest
from app.offer_letters.pdf_service import build_offer_letter_pdf_bytes

logger = logging.getLogger("offer_letter_service")

VALID_STATUSES = {"pending", "verified", "issued", "needs_correction", "rejected"}
PENDING_REVIEW_STATUS = "pending"


def _existing_year_max_seq(db: Session, year: int) -> int:
    """Return the highest numeric sequence already persisted for IVT/OL/<year>/NNNN."""
    prefix = f"IVT/OL/{year}/"
    rows = (
        db.query(OfferLetterRequest.offer_letter_number)
        .filter(OfferLetterRequest.offer_letter_number.like(f"{prefix}%"))
        .all()
    )
    highest = 0
    for (num_str,) in rows:
        if not num_str:
            continue
        tail = num_str[len(prefix):].strip()
        if tail.isdigit():
            highest = max(highest, int(tail))
    return highest


def allocate_offer_letter_number(db: Session, year: Optional[int] = None) -> str:
    """Atomically increment and format the next sequential IVT/OL/YYYY/NNNN identifier."""
    target_year = int(year or datetime.utcnow().year)
    seq_row = db.execute(
        text(
            """
            INSERT INTO offer_letter_sequences (year, last_seq)
            VALUES (:year, 1)
            ON CONFLICT (year) DO UPDATE
            SET last_seq = offer_letter_sequences.last_seq + 1
            RETURNING last_seq
            """
        ),
        {"year": target_year},
    ).fetchone()
    next_seq = int(seq_row[0]) if seq_row else 1

    # Sync against any pre-existing numbered rows created before sequence tracking existed.
    existing_max = _existing_year_max_seq(db, target_year)
    if next_seq <= existing_max:
        bumped = existing_max + 1
        updated_row = db.execute(
            text(
                """
                UPDATE offer_letter_sequences
                SET last_seq = :bumped
                WHERE year = :year AND last_seq < :bumped
                RETURNING last_seq
                """
            ),
            {"year": target_year, "bumped": bumped},
        ).fetchone()
        if updated_row:
            next_seq = int(updated_row[0])
        else:
            again = db.execute(
                text(
                    """
                    UPDATE offer_letter_sequences
                    SET last_seq = last_seq + 1
                    WHERE year = :year
                    RETURNING last_seq
                    """
                ),
                {"year": target_year},
            ).fetchone()
            next_seq = int(again[0]) if again else bumped

    return f"IVT/OL/{target_year}/{next_seq:04d}"


def _deliver_status_email(
    db: Session,
    record: OfferLetterRequest,
    target_status: str,
) -> Optional[str]:
    """Send status notification email, audit result in DB, and return any failure warning."""
    recipients: list[str] = []
    error_msg: Optional[str] = None

    if target_status == "issued":
        pdf_bytes = build_offer_letter_pdf_bytes(record)
        recipients, error_msg = send_offer_letter_issued_email(record, pdf_bytes)
    elif target_status == "needs_correction":
        recipients, error_msg = send_offer_letter_correction_email(record)
    else:
        return None

    record.email_recipients = ", ".join(recipients) if recipients else None
    if error_msg:
        record.email_error = error_msg
        warning = (
            f"Status saved as '{target_status}', but email delivery failed: {error_msg}. "
            "Use 'Resend Email' after verifying SMTP settings."
        )
    else:
        record.email_sent_at = datetime.utcnow()
        record.email_error = None
        warning = None

    db.commit()
    db.refresh(record)
    return warning


def update_status_and_notify(
    db: Session,
    req_id: int,
    raw_status: str,
    admin_notes: Optional[str] = None,
) -> tuple[OfferLetterRequest, Optional[str]]:
    """Update submission status atomically and send email only when status changes.

    - Assigns IVT/OL/YYYY/NNNN once on first transition to 'issued' and preserves it forever.
    - Commits status & offer number before emailing so SMTP errors never roll back status.
    """
    next_status = (raw_status or "").strip().lower()
    if next_status not in VALID_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{raw_status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}",
        )

    for attempt in range(3):
        record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
        if not record:
            raise HTTPException(status_code=404, detail="Offer letter submission not found")

        previous_status = (record.status or "pending").strip().lower()
        status_changed = next_status != previous_status

        record.status = next_status
        if admin_notes is not None:
            record.admin_notes = admin_notes.strip() or None

        if next_status == "issued":
            if not (record.offer_letter_number and record.offer_letter_number.strip()):
                record.offer_letter_number = allocate_offer_letter_number(db)
            if record.issued_at is None:
                record.issued_at = datetime.utcnow()

        record.updated_at = datetime.utcnow()

        try:
            db.commit()
            db.refresh(record)
            break
        except IntegrityError as exc:
            db.rollback()
            logger.warning("Retrying offer letter commit after sequence contention (attempt=%s): %s", attempt + 1, exc)
            if attempt == 2:
                raise HTTPException(
                    status_code=409,
                    detail="Concurrent offer letter numbering conflict. Please retry.",
                ) from exc

    email_warning: Optional[str] = None
    if status_changed and next_status in {"issued", "needs_correction"}:
        email_warning = _deliver_status_email(db, record, next_status)

    return record, email_warning


def resend_offer_letter_email(
    db: Session,
    req_id: int,
) -> tuple[OfferLetterRequest, Optional[str]]:
    """Manually resend notification email for an 'issued' or 'needs_correction' submission."""
    record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Offer letter submission not found")

    current_status = (record.status or "").strip().lower()
    if current_status not in {"issued", "needs_correction"}:
        raise HTTPException(
            status_code=400,
            detail="Emails can only be resent when status is 'issued' or 'needs_correction'.",
        )

    if current_status == "issued" and not (record.offer_letter_number and record.offer_letter_number.strip()):
        record.offer_letter_number = allocate_offer_letter_number(db)
        if record.issued_at is None:
            record.issued_at = datetime.utcnow()
        db.commit()
        db.refresh(record)

    email_warning = _deliver_status_email(db, record, current_status)
    return record, email_warning
