"""Routes for Offer Letter PDF preview/download, email resend, and live pending badge count."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr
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
    update_status_and_notify,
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


class AdminOfferLetterIssueInput(BaseModel):
    full_name: str
    email: EmailStr
    phone: str = "N/A"
    college_name: str
    college_uid: str = "N/A"
    college_address: str = "On Record"
    student_address: str = "On Record"
    city: str = ""
    state: str = ""
    pincode: str = ""
    degree_branch: str = "B.Tech / Undergraduate"
    year_of_study: str = "3rd Year"
    tpo_name: Optional[str] = None
    tpo_email: Optional[str] = None
    internship_domain: str
    duration: str = "2 Months"
    start_date: str
    end_date: str
    internship_mode: str = "Virtual / Remote"
    program_type: Optional[str] = "Pre-Hire Virtual Internship"
    resume_filename: str = ""
    passport_photo_url: str = ""
    admin_notes: Optional[str] = None
    send_immediately: bool = True


@router.post(
    "/admin/offer-letters/issue",
    response_model=OfferLetterRequestResponse,
    status_code=201,
)
async def admin_create_and_issue_offer_letter(
    payload: AdminOfferLetterIssueInput,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin-only endpoint to prepare, issue, and email an Official Offer Letter directly from Admin Console."""
    record = OfferLetterRequest(
        full_name=payload.full_name.strip(),
        email=str(payload.email).strip().lower(),
        phone=(payload.phone or "N/A").strip(),
        student_address=(payload.student_address or "On Record").strip(),
        city=(payload.city or "").strip(),
        state=(payload.state or "").strip(),
        pincode=(payload.pincode or "").strip(),
        passport_photo_url=(payload.passport_photo_url or "").strip(),
        college_uid=(payload.college_uid or "N/A").strip(),
        college_name=payload.college_name.strip(),
        college_address=(payload.college_address or "On Record").strip(),
        degree_branch=(payload.degree_branch or "Undergraduate").strip(),
        year_of_study=(payload.year_of_study or "3rd Year").strip(),
        tpo_name=payload.tpo_name.strip() if payload.tpo_name else None,
        tpo_email=payload.tpo_email.strip().lower() if payload.tpo_email else None,
        internship_domain=payload.internship_domain.strip(),
        duration=payload.duration.strip(),
        start_date=payload.start_date.strip(),
        end_date=payload.end_date.strip(),
        internship_mode=payload.internship_mode.strip(),
        program_type=payload.program_type.strip() if payload.program_type else None,
        resume_filename=(payload.resume_filename or "").strip(),
        declaration_accepted=True,
        status="pending",
    )
    db.add(record)
    db.flush()
    year = datetime.utcnow().year
    record.reference_code = f"IV-OL-{year}-{record.id:04d}"
    db.commit()
    db.refresh(record)

    email_warning: Optional[str] = None
    if payload.send_immediately:
        record, email_warning = await run_in_threadpool(
            update_status_and_notify,
            db,
            record.id,
            "issued",
            payload.admin_notes,
        )

    resp = OfferLetterRequestResponse.model_validate(record)
    resp.email_warning = email_warning
    return resp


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


class AdminOfferLetterIssueInput(BaseModel):
    full_name: str
    email: EmailStr
    phone: str = "N/A"
    college_name: str
    college_uid: str = "N/A"
    college_address: str = "On Record"
    student_address: str = "On Record"
    city: str = ""
    state: str = ""
    pincode: str = ""
    degree_branch: str = "B.Tech / Undergraduate"
    year_of_study: str = "3rd Year"
    tpo_name: Optional[str] = None
    tpo_email: Optional[str] = None
    internship_domain: str
    duration: str = "2 Months"
    start_date: str
    end_date: str
    internship_mode: str = "Virtual / Remote"
    program_type: Optional[str] = "Pre-Hire Virtual Internship"
    resume_filename: str = ""
    passport_photo_url: str = ""
    admin_notes: Optional[str] = None
    send_immediately: bool = True


@router.post(
    "/admin/offer-letters/issue",
    response_model=OfferLetterRequestResponse,
    status_code=201,
)
async def admin_create_and_issue_offer_letter(
    payload: AdminOfferLetterIssueInput,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin-only endpoint to prepare, issue, and email an Official Offer Letter directly from Admin Console."""
    record = OfferLetterRequest(
        full_name=payload.full_name.strip(),
        email=str(payload.email).strip().lower(),
        phone=(payload.phone or "N/A").strip(),
        student_address=(payload.student_address or "On Record").strip(),
        city=(payload.city or "").strip(),
        state=(payload.state or "").strip(),
        pincode=(payload.pincode or "").strip(),
        passport_photo_url=(payload.passport_photo_url or "").strip(),
        college_uid=(payload.college_uid or "N/A").strip(),
        college_name=payload.college_name.strip(),
        college_address=(payload.college_address or "On Record").strip(),
        degree_branch=(payload.degree_branch or "Undergraduate").strip(),
        year_of_study=(payload.year_of_study or "3rd Year").strip(),
        tpo_name=payload.tpo_name.strip() if payload.tpo_name else None,
        tpo_email=payload.tpo_email.strip().lower() if payload.tpo_email else None,
        internship_domain=payload.internship_domain.strip(),
        duration=payload.duration.strip(),
        start_date=payload.start_date.strip(),
        end_date=payload.end_date.strip(),
        internship_mode=payload.internship_mode.strip(),
        program_type=payload.program_type.strip() if payload.program_type else None,
        resume_filename=(payload.resume_filename or "").strip(),
        declaration_accepted=True,
        status="pending",
    )
    db.add(record)
    db.flush()
    year = datetime.utcnow().year
    record.reference_code = f"IV-OL-{year}-{record.id:04d}"
    db.commit()
    db.refresh(record)

    email_warning: Optional[str] = None
    if payload.send_immediately:
        record, email_warning = await run_in_threadpool(
            update_status_and_notify,
            db,
            record.id,
            "issued",
            payload.admin_notes,
        )

    resp = OfferLetterRequestResponse.model_validate(record)
    resp.email_warning = email_warning
    return resp
