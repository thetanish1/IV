"""Routes for Offer Letter PDF preview/download, email resend, and live pending badge count."""

from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.auth.models import Admin
from app.offer_letters.models import OfferLetterRequest
from app.offer_letters.pdf_service import build_offer_letter_pdf_bytes
from app.offer_letters.schemas import OfferLetterRequestResponse
from app.offer_letters.service import (
    PENDING_REVIEW_STATUS,
    resend_offer_letter_email,
)
from app.shared.database import get_db
from app.shared.dependencies import require_permission
from app.shared.security import decode_access_token

router = APIRouter(tags=["Offer Letter Generator"])

user_bearer = HTTPBearer(auto_error=False)


def get_current_student_email(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(user_bearer),
) -> str:
    """Authenticate student site-user JWT and return their normalized email."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Please sign in to download your official offer letter.",
        )

    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")

    email = payload.get("sub")
    if not email or not isinstance(email, str):
        raise HTTPException(status_code=401, detail="Invalid session token payload.")
    return email.strip().lower()


def _build_pdf_response(pdf_bytes: bytes, offer_number: Optional[str], req_id: int, download: bool) -> Response:
    raw_ref = offer_number or f"Offer_Letter_{req_id}"
    safe_ref = re.sub(r"[^A-Za-z0-9._-]+", "_", raw_ref).strip("_") or f"Offer_Letter_{req_id}"
    filename = f"InternVision_{safe_ref}.pdf"
    disposition = "attachment" if download else "inline"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/admin/offer-letters/pending-count")
def admin_offer_letters_pending_count(
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Lightweight indexed count of submissions with status='pending' for admin badge."""
    pending_count = (
        db.query(func.count(OfferLetterRequest.id))
        .filter(OfferLetterRequest.status == PENDING_REVIEW_STATUS)
        .scalar()
        or 0
    )
    return {"pending_count": int(pending_count), "counted_statuses": [PENDING_REVIEW_STATUS]}


@router.get("/admin/offer-letters/{req_id}/pdf")
async def admin_get_offer_letter_pdf(
    req_id: int,
    download: bool = Query(False),
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin endpoint to preview (inline) or download any submission's Offer Letter PDF."""
    record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Offer letter submission not found")

    pdf_bytes = await run_in_threadpool(build_offer_letter_pdf_bytes, record)
    return _build_pdf_response(pdf_bytes, record.offer_letter_number, record.id, download=download)


@router.post(
    "/admin/offer-letters/{req_id}/resend-email",
    response_model=OfferLetterRequestResponse,
)
async def admin_resend_offer_letter_email(
    req_id: int,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin endpoint to retry status email notification without modifying status."""
    record, email_warning = await run_in_threadpool(resend_offer_letter_email, db, req_id)
    response_obj = OfferLetterRequestResponse.model_validate(record)
    response_obj.email_warning = email_warning
    return response_obj


@router.get("/offer-letters/{req_id}/pdf")
async def student_download_own_offer_letter_pdf(
    req_id: int,
    download: bool = Query(True),
    db: Session = Depends(get_db),
    student_email: str = Depends(get_current_student_email),
):
    """Student endpoint to download their own PDF strictly when status is 'issued'."""
    record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Offer letter submission not found")

    if (record.email or "").strip().lower() != student_email:
        raise HTTPException(
            status_code=403,
            detail="You are only authorized to download your own offer letter.",
        )

    if (record.status or "").strip().lower() != "issued":
        raise HTTPException(
            status_code=409,
            detail="Your official offer letter will become downloadable once its status is 'issued'.",
        )

    pdf_bytes = await run_in_threadpool(build_offer_letter_pdf_bytes, record)
    return _build_pdf_response(pdf_bytes, record.offer_letter_number, record.id, download=download)
