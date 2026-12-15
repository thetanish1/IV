from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Text, Boolean
from app.shared.database import Base


class OfferLetterRequest(Base):
    """Stores student-submitted details required to generate an official Internship Offer Letter."""
    __tablename__ = "offer_letter_requests"

    id = Column(Integer, primary_key=True, index=True)
    reference_code = Column(String(64), unique=True, index=True, nullable=True)

    # Personal & Contact Details
    full_name = Column(String(255), nullable=False)
    email = Column(String(255), index=True, nullable=False)
    phone = Column(String(50), nullable=False)
    alternate_phone = Column(String(50), nullable=True)
    date_of_birth = Column(String(50), nullable=True)
    gender = Column(String(30), nullable=True)

    # Student Residential / Communication Address
    student_address = Column(Text, nullable=False)
    city = Column(String(120), nullable=False)
    state = Column(String(120), nullable=False)
    pincode = Column(String(20), nullable=False)

    # Professional Passport Photo
    passport_photo_url = Column(String(500), nullable=False)
    passport_photo_original_name = Column(String(255), nullable=True)

    # College / University Details
    college_uid = Column(String(120), index=True, nullable=False)
    college_name = Column(String(255), nullable=False)
    college_address = Column(Text, nullable=False)
    degree_branch = Column(String(200), nullable=False)
    year_of_study = Column(String(80), nullable=False)
    cgpa = Column(String(40), nullable=True)
    tpo_name = Column(String(255), nullable=True)
    tpo_email = Column(String(255), nullable=True)

    # Internship & Offer Letter Details
    internship_domain = Column(String(150), nullable=False)
    duration = Column(String(60), nullable=False)
    start_date = Column(String(50), nullable=False)
    end_date = Column(String(50), nullable=False)
    internship_mode = Column(String(60), nullable=False, default="Virtual / Remote")
    program_type = Column(String(120), nullable=True)
    application_ref = Column(String(120), nullable=True)

    # Resume & Professional Profiles
    resume_filename = Column(String(500), nullable=False)
    resume_original_name = Column(String(255), nullable=True)
    linkedin_url = Column(String(500), nullable=True)
    github_url = Column(String(500), nullable=True)
    portfolio_url = Column(String(500), nullable=True)
    skills = Column(Text, nullable=True)
    additional_notes = Column(Text, nullable=True)

    # Verification & Admin Workflow
    declaration_accepted = Column(Boolean, default=True, nullable=False)
    status = Column(String(50), default="pending", index=True)  # pending, verified, issued, needs_correction
    offer_letter_number = Column(String(100), nullable=True, unique=True)
    issued_at = Column(DateTime, nullable=True)
    email_sent_at = Column(DateTime, nullable=True)
    email_recipients = Column(Text, nullable=True)
    email_error = Column(Text, nullable=True)
    admin_notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class OfferLetterSequence(Base):
    """Per-year atomic sequence counter for IVT/OL/YYYY/NNNN offer letter numbers."""

    __tablename__ = "offer_letter_sequences"

    year = Column(Integer, primary_key=True)
    last_seq = Column(Integer, nullable=False, default=0)
