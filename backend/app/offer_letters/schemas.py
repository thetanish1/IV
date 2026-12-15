from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator


class OfferLetterRequestCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: str
    alternate_phone: Optional[str] = None
    date_of_birth: Optional[str] = None
    gender: Optional[str] = None

    student_address: str
    city: str
    state: str
    pincode: str

    passport_photo_url: str
    passport_photo_original_name: Optional[str] = None

    college_uid: str
    college_name: str
    college_address: str
    degree_branch: str
    year_of_study: str
    cgpa: Optional[str] = None
    tpo_name: Optional[str] = None
    tpo_email: Optional[str] = None

    internship_domain: str
    duration: str
    start_date: str
    end_date: str
    internship_mode: str = "Virtual / Remote"
    program_type: Optional[str] = None
    application_ref: Optional[str] = None

    resume_filename: str
    resume_original_name: Optional[str] = None
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    skills: Optional[str] = None
    additional_notes: Optional[str] = None

    declaration_accepted: bool = True

    @field_validator(
        "full_name",
        "phone",
        "student_address",
        "city",
        "state",
        "pincode",
        "passport_photo_url",
        "college_uid",
        "college_name",
        "college_address",
        "degree_branch",
        "year_of_study",
        "internship_domain",
        "duration",
        "start_date",
        "end_date",
        "resume_filename",
    )
    @classmethod
    def must_not_be_empty(cls, v: str) -> str:
        if not v or not str(v).strip():
            raise ValueError("This field is required and cannot be blank.")
        return str(v).strip()

    @field_validator("declaration_accepted")
    @classmethod
    def must_accept_declaration(cls, v: bool) -> bool:
        if not v:
            raise ValueError("You must accept the declaration before submitting.")
        return v


class OfferLetterRequestResponse(BaseModel):
    id: int
    reference_code: Optional[str] = None
    full_name: str
    email: str
    phone: str
    alternate_phone: Optional[str] = None
    date_of_birth: Optional[str] = None
    gender: Optional[str] = None

    student_address: str
    city: str
    state: str
    pincode: str

    passport_photo_url: str
    passport_photo_original_name: Optional[str] = None

    college_uid: str
    college_name: str
    college_address: str
    degree_branch: str
    year_of_study: str
    cgpa: Optional[str] = None
    tpo_name: Optional[str] = None
    tpo_email: Optional[str] = None

    internship_domain: str
    duration: str
    start_date: str
    end_date: str
    internship_mode: str
    program_type: Optional[str] = None
    application_ref: Optional[str] = None

    resume_filename: str
    resume_original_name: Optional[str] = None
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    skills: Optional[str] = None
    additional_notes: Optional[str] = None

    declaration_accepted: bool
    status: str
    offer_letter_number: Optional[str] = None
    issued_at: Optional[datetime] = None
    email_sent_at: Optional[datetime] = None
    email_recipients: Optional[str] = None
    email_error: Optional[str] = None
    email_warning: Optional[str] = None
    admin_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OfferLetterStatusUpdate(BaseModel):
    status: str
    offer_letter_number: Optional[str] = None
    admin_notes: Optional[str] = None
