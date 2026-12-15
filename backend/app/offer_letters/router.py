import os
import math
import uuid
import logging
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, status, UploadFile, File, HTTPException, BackgroundTasks, Query
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session
from sqlalchemy import func
import cloudinary.uploader

from app.shared.database import get_db
from app.shared.dependencies import require_permission
from app.shared.email_service import send_offer_letter_info_received_email
from app.internship.router import configure_cloudinary, RESUME_DIR, ALLOWED_RESUME_TYPES, MAX_RESUME_SIZE
from app.offer_letters.models import OfferLetterRequest
from app.offer_letters.schemas import (
    OfferLetterRequestCreate,
    OfferLetterRequestResponse,
    OfferLetterStatusUpdate,
)
from app.auth.models import Admin

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Offer Letter Information"])

PASSPORT_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "passports")
os.makedirs(PASSPORT_DIR, exist_ok=True)
os.makedirs(RESUME_DIR, exist_ok=True)

ALLOWED_PASSPORT_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
}
ALLOWED_PASSPORT_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_PASSPORT_SIZE = 5 * 1024 * 1024  # 5 MB
VALID_STATUSES = {"pending", "verified", "issued", "needs_correction", "rejected"}


@router.post("/offer-letters/upload-passport")
async def upload_passport_photo(file: UploadFile = File(...)):
    """Upload a student's professional passport-size photograph (PNG/JPG/WEBP, max 5MB)."""
    ext = os.path.splitext(file.filename or "")[-1].lower()
    if ext not in ALLOWED_PASSPORT_EXTS and file.content_type not in ALLOWED_PASSPORT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only PNG, JPG, JPEG, or WEBP image files are accepted for the passport photograph.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded passport photo file is empty.")
    if len(content) > MAX_PASSPORT_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Passport photo file size exceeds maximum allowed limit of 5MB.",
        )

    safe_ext = ext if ext in ALLOWED_PASSPORT_EXTS else ".jpg"
    unique_filename = f"passport_{uuid.uuid4().hex}{safe_ext}"

    if configure_cloudinary():
        try:
            upload_result = cloudinary.uploader.upload(
                content,
                folder="internvision/offer_passports",
                resource_type="image",
                public_id=f"passport_{uuid.uuid4().hex}",
                use_filename=True,
                unique_filename=True,
            )
            secure_url = upload_result.get("secure_url") or upload_result.get("url")
            if secure_url:
                return {
                    "filename": secure_url,
                    "url": secure_url,
                    "original_name": file.filename,
                    "storage": "cloudinary",
                }
        except Exception as e:
            logger.error(f"Cloudinary passport upload failed, falling back to local storage: {e}")

    save_path = os.path.join(PASSPORT_DIR, unique_filename)
    with open(save_path, "wb") as f:
        f.write(content)

    return {
        "filename": unique_filename,
        "url": f"/api/offer-letters/passport/{unique_filename}",
        "original_name": file.filename,
        "storage": "local",
    }


@router.get("/offer-letters/passport/{filename:path}")
def get_passport_photo(filename: str):
    """Serve uploaded student passport photo."""
    if filename.startswith("http://") or filename.startswith("https://"):
        return RedirectResponse(url=filename)

    safe_filename = os.path.basename(filename)
    file_path = os.path.join(PASSPORT_DIR, safe_filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Passport photo not found")

    return FileResponse(path=file_path, filename=safe_filename)


@router.post("/offer-letters/upload-resume")
async def upload_offer_resume(file: UploadFile = File(...)):
    """Upload student resume (PDF/DOC/DOCX, max 10MB) for Offer Letter verification."""
    filename_lower = (file.filename or "").lower()
    valid_ext = any(filename_lower.endswith(ext) for ext in [".pdf", ".doc", ".docx"])
    if not valid_ext and file.content_type not in ALLOWED_RESUME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, DOC, or DOCX files are accepted for resume upload.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded resume file is empty.")
    if len(content) > MAX_RESUME_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Resume file size exceeds maximum allowed limit of 10MB.",
        )

    ext = os.path.splitext(file.filename or "resume")[-1] or ".pdf"
    unique_filename = f"ol_resume_{uuid.uuid4().hex}{ext}"

    if configure_cloudinary():
        try:
            upload_result = cloudinary.uploader.upload(
                content,
                folder="internvision/offer_resumes",
                resource_type="auto",
                public_id=f"ol_resume_{uuid.uuid4().hex}",
                use_filename=True,
                unique_filename=True,
                flags="attachment:false",
            )
            secure_url = upload_result.get("secure_url") or upload_result.get("url")
            if secure_url:
                return {
                    "filename": secure_url,
                    "url": secure_url,
                    "original_name": file.filename,
                    "storage": "cloudinary",
                }
        except Exception as e:
            logger.error(f"Cloudinary offer resume upload failed, falling back to local storage: {e}")

    save_path = os.path.join(RESUME_DIR, unique_filename)
    with open(save_path, "wb") as f:
        f.write(content)

    return {
        "filename": unique_filename,
        "url": f"/api/applications/resume/{unique_filename}",
        "original_name": file.filename,
        "storage": "local",
    }


@router.post("/offer-letters", response_model=OfferLetterRequestResponse, status_code=status.HTTP_201_CREATED)
def submit_offer_letter_info(
    payload: OfferLetterRequestCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Submit student details required to generate an official Internship Offer Letter."""
    data = payload.model_dump()
    data["email"] = str(payload.email).strip().lower()
    if data.get("tpo_email"):
        data["tpo_email"] = data["tpo_email"].strip().lower()
    data["status"] = "pending"

    record = OfferLetterRequest(**data)
    db.add(record)
    db.flush()

    year = datetime.utcnow().year
    record.reference_code = f"IV-OL-{year}-{record.id:04d}"
    db.commit()
    db.refresh(record)

    background_tasks.add_task(
        send_offer_letter_info_received_email,
        student_email=record.email,
        student_name=record.full_name,
        reference_code=record.reference_code,
        college_name=record.college_name,
        college_uid=record.college_uid,
        internship_domain=record.internship_domain,
        duration=record.duration,
        start_date=record.start_date,
        end_date=record.end_date,
    )

    return record


@router.get("/offer-letters/my")
def get_my_offer_letter_requests(
    email: str = Query(..., min_length=3),
    db: Session = Depends(get_db),
):
    """Look up submitted offer letter requests for a given student email."""
    clean_email = email.strip().lower()
    records = (
        db.query(OfferLetterRequest)
        .filter(func.lower(OfferLetterRequest.email) == clean_email)
        .order_by(OfferLetterRequest.created_at.desc())
        .all()
    )
    return [OfferLetterRequestResponse.model_validate(r) for r in records]


@router.get("/admin/offer-letters")
def admin_list_offer_letter_requests(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    q: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    duration: Optional[str] = None,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin endpoint to list and filter student Offer Letter information submissions."""
    query = db.query(OfferLetterRequest)

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(
            OfferLetterRequest.full_name.ilike(pattern)
            | OfferLetterRequest.email.ilike(pattern)
            | OfferLetterRequest.college_name.ilike(pattern)
            | OfferLetterRequest.college_uid.ilike(pattern)
            | OfferLetterRequest.reference_code.ilike(pattern)
            | OfferLetterRequest.internship_domain.ilike(pattern)
        )

    if status_filter and status_filter != "all":
        query = query.filter(OfferLetterRequest.status == status_filter)

    if duration and duration != "all":
        query = query.filter(OfferLetterRequest.duration == duration)

    total = query.count()
    total_pages = math.ceil(total / limit) if total > 0 else 1
    items = (
        query.order_by(OfferLetterRequest.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
        "items": [OfferLetterRequestResponse.model_validate(item) for item in items],
    }


@router.patch("/admin/offer-letters/{req_id}/status", response_model=OfferLetterRequestResponse)
def admin_update_offer_letter_status(
    req_id: int,
    payload: OfferLetterStatusUpdate,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin endpoint to verify, mark issued, or request corrections on an Offer Letter submission."""
    record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Offer letter submission not found")

    next_status = payload.status.strip().lower()
    if next_status not in VALID_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{payload.status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}",
        )

    record.status = next_status
    if payload.offer_letter_number is not None:
        record.offer_letter_number = payload.offer_letter_number.strip() or None
    if payload.admin_notes is not None:
        record.admin_notes = payload.admin_notes.strip() or None
    record.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(record)
    return record


@router.delete("/admin/offer-letters/{req_id}")
def admin_delete_offer_letter_request(
    req_id: int,
    db: Session = Depends(get_db),
    current_admin: Admin = Depends(require_permission("applications")),
):
    """Admin endpoint to delete an Offer Letter submission record."""
    record = db.query(OfferLetterRequest).filter(OfferLetterRequest.id == req_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Offer letter submission not found")

    db.delete(record)
    db.commit()
    return {"success": True, "message": f"Offer letter record for '{record.full_name}' deleted."}
