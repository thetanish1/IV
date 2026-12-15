import io
import os
import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_app.db"

from app.main import app
from app.shared.database import Base, engine as shared_engine, SessionLocal, get_db


def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.create_all(bind=shared_engine)
    from app.seed import seed_db
    seed_db()
    yield
    Base.metadata.drop_all(bind=shared_engine)


client = TestClient(app)


def _get_admin_token() -> str:
    res = client.post(
        "/api/auth/login",
        data={"username": "admin@internvision.tech", "password": "Admin@123456"},
    )
    assert res.status_code == 200
    return res.json()["access_token"]


def test_upload_passport_and_resume_validation():
    # Reject invalid passport file extension/type
    bad_passport = client.post(
        "/api/offer-letters/upload-passport",
        files={"file": ("script.txt", b"not an image", "text/plain")},
    )
    assert bad_passport.status_code == 400

    # Accept valid PNG passport photo
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    good_passport = client.post(
        "/api/offer-letters/upload-passport",
        files={"file": ("passport.png", png_bytes, "image/png")},
    )
    assert good_passport.status_code == 200
    assert "url" in good_passport.json()

    # Reject invalid resume type
    bad_resume = client.post(
        "/api/offer-letters/upload-resume",
        files={"file": ("photo.png", png_bytes, "image/png")},
    )
    assert bad_resume.status_code == 400

    # Accept valid PDF resume
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
    good_resume = client.post(
        "/api/offer-letters/upload-resume",
        files={"file": ("student_resume.pdf", pdf_bytes, "application/pdf")},
    )
    assert good_resume.status_code == 200
    assert good_resume.json()["original_name"] == "student_resume.pdf"


def test_offer_letter_submit_lookup_admin_and_export():
    payload = {
        "full_name": "Aarav Sharma",
        "email": "aarav.sharma@example.com",
        "phone": "+91 9876543210",
        "alternate_phone": "+91 9876500000",
        "date_of_birth": "2004-05-15",
        "gender": "Male",
        "student_address": "42 MG Road, Shivaji Nagar",
        "city": "Pune",
        "state": "Maharashtra",
        "pincode": "411005",
        "passport_photo_url": "/api/offer-letters/passport/test_photo.jpg",
        "passport_photo_original_name": "test_photo.jpg",
        "college_uid": "22BCS10452",
        "college_name": "Pune Institute of Computer Technology",
        "college_address": "Survey No. 27, Near Trimurti Chowk, Dhankawadi, Pune, Maharashtra 411043",
        "degree_branch": "B.E. Computer Engineering",
        "year_of_study": "3rd Year",
        "cgpa": "9.1 CGPA",
        "tpo_name": "Dr. S. Kulkarni",
        "tpo_email": "tpo@pict.edu",
        "internship_domain": "Full Stack Web Development",
        "duration": "2 Months",
        "start_date": "2026-06-01",
        "end_date": "2026-08-01",
        "internship_mode": "Virtual / Remote",
        "program_type": "Pre-Hire Virtual Internship",
        "resume_filename": "test_resume.pdf",
        "resume_original_name": "aarav_resume.pdf",
        "linkedin_url": "https://linkedin.com/in/aarav",
        "github_url": "https://github.com/aarav",
        "skills": "Next.js, React, FastAPI, PostgreSQL",
        "additional_notes": "Please include College UID on offer letter",
        "declaration_accepted": True,
    }

    create_res = client.post("/api/offer-letters", json=payload)
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["full_name"] == "Aarav Sharma"
    assert created["college_uid"] == "22BCS10452"
    assert created["reference_code"].startswith("IV-OL-")
    assert created["status"] == "pending"

    # Lookup by email
    my_res = client.get("/api/offer-letters/my", params={"email": "AARAV.SHARMA@example.com"})
    assert my_res.status_code == 200
    items = my_res.json()
    assert len(items) == 1
    assert items[0]["college_name"] == "Pune Institute of Computer Technology"

    # Admin list & update status
    token = _get_admin_token()
    headers = {"Authorization": f"Bearer {token}"}

    list_res = client.get("/api/admin/offer-letters", headers=headers, params={"q": "22BCS10452"})
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1

    patch_res = client.patch(
        f"/api/admin/offer-letters/{created['id']}/status",
        headers=headers,
        json={
            "status": "issued",
            "offer_letter_number": "IVT/OL/2026/0001",
            "admin_notes": "Verified and issued.",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "issued"
    assert patch_res.json()["offer_letter_number"] == "IVT/OL/2026/0001"

    # Excel export
    export_res = client.get("/api/admin/export/offer-letters", headers=headers)
    assert export_res.status_code == 200
    assert "spreadsheetml" in export_res.headers["content-type"]

    # Delete record
    del_res = client.delete(f"/api/admin/offer-letters/{created['id']}", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json()["success"] is True


def test_offer_letter_requires_declaration_and_required_fields():
    bad_payload = {
        "full_name": "Test Student",
        "email": "test@example.com",
        "phone": "9999999999",
        "student_address": "123 Street",
        "city": "Delhi",
        "state": "Delhi",
        "pincode": "110001",
        "passport_photo_url": "/api/offer-letters/passport/p.jpg",
        "college_uid": "UID123",
        "college_name": "Test College",
        "college_address": "Test Campus",
        "degree_branch": "B.Tech",
        "year_of_study": "3rd Year",
        "internship_domain": "Python Developer",
        "duration": "1 Month",
        "start_date": "2026-06-01",
        "end_date": "2026-07-01",
        "resume_filename": "r.pdf",
        "declaration_accepted": False,
    }
    res = client.post("/api/offer-letters", json=bad_payload)
    assert res.status_code == 422
