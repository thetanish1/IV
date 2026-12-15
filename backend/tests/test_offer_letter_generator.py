"""Tests for Offer Letter Generator: numbering, auto-email, PDF layout, RBAC/ownership, and pending badge."""

import io
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

os.environ["DATABASE_URL"] = "sqlite:///./test_app.db"

from app.main import app  # noqa: E402
from app.offer_letters import email_helpers, pdf_service, service  # noqa: E402
from app.offer_letters.migrations import run_offer_letter_migrations  # noqa: E402
from app.offer_letters.models import OfferLetterRequest  # noqa: E402
from app.shared.database import Base, SessionLocal, engine as shared_engine, get_db  # noqa: E402
from app.shared.security import create_access_token  # noqa: E402


def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_db():
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=shared_engine)
    run_offer_letter_migrations(shared_engine)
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


def _make_sample_png_file(filename: str) -> str:
    os.makedirs(pdf_service.PASSPORT_DIR, exist_ok=True)
    path = os.path.join(pdf_service.PASSPORT_DIR, filename)
    img = Image.new("RGB", (240, 300), color=(37, 99, 235))
    img.save(path, format="PNG")
    return path


def _create_submission(
    *,
    email: str = "student.one@example.com",
    full_name: str = "Aarav Sharma",
    tpo_email: str | None = None,
    passport_photo_url: str = "/api/offer-letters/passport/missing_photo.png",
    college_address: str = "Survey No. 27, Dhankawadi, Pune, Maharashtra 411043",
    student_address: str = "42 MG Road, Shivaji Nagar",
) -> dict:
    payload = {
        "full_name": full_name,
        "email": email,
        "phone": "+91 9876543210",
        "student_address": student_address,
        "city": "Pune",
        "state": "Maharashtra",
        "pincode": "411005",
        "passport_photo_url": passport_photo_url,
        "college_uid": "22BCS10452",
        "college_name": "Pune Institute of Computer Technology",
        "college_address": college_address,
        "degree_branch": "B.E. Computer Engineering",
        "year_of_study": "3rd Year",
        "tpo_email": tpo_email,
        "internship_domain": "Full Stack Web Development",
        "duration": "2 Months",
        "start_date": "2026-06-01",
        "end_date": "2026-07-31",
        "internship_mode": "Virtual / Remote",
        "resume_filename": "resume_test.pdf",
        "declaration_accepted": True,
    }
    res = client.post("/api/offer-letters", json=payload)
    assert res.status_code == 201, res.text
    return res.json()


def test_offer_letter_number_sequence_uniqueness_and_immutability(monkeypatch):
    monkeypatch.setattr(email_helpers, "_send_mime_message", lambda **kwargs: None)
    token = _get_admin_token()
    headers = {"Authorization": f"Bearer {token}"}
    year = datetime.utcnow().year

    s1 = _create_submission(email="seq1@example.com", full_name="Student One")
    s2 = _create_submission(email="seq2@example.com", full_name="Student Two")

    # Non-issued transition does not assign offer letter number
    r_ver = client.patch(
        f"/api/admin/offer-letters/{s1['id']}/status",
        headers=headers,
        json={"status": "verified"},
    )
    assert r_ver.status_code == 200
    assert r_ver.json()["offer_letter_number"] is None

    # First issue assigns IVT/OL/<year>/0001
    r1 = client.patch(
        f"/api/admin/offer-letters/{s1['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert r1.status_code == 200
    num1 = r1.json()["offer_letter_number"]
    assert num1 == f"IVT/OL/{year}/0001"
    assert r1.json()["issued_at"] is not None

    # Second student issue gets IVT/OL/<year>/0002
    r2 = client.patch(
        f"/api/admin/offer-letters/{s2['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert r2.status_code == 200
    num2 = r2.json()["offer_letter_number"]
    assert num2 == f"IVT/OL/{year}/0002"
    assert num1 != num2

    # Changing status away and re-issuing NEVER changes original number
    client.patch(
        f"/api/admin/offer-letters/{s1['id']}/status",
        headers=headers,
        json={"status": "needs_correction", "admin_notes": "Clarify UID"},
    )
    r1_reissued = client.patch(
        f"/api/admin/offer-letters/{s1['id']}/status",
        headers=headers,
        json={"status": "issued", "offer_letter_number": "IVT/OL/9999/9999"},
    )
    assert r1_reissued.status_code == 200
    assert r1_reissued.json()["offer_letter_number"] == num1


def test_concurrent_number_allocation_produces_unique_sequences():
    def worker(_idx: int) -> str:
        db = SessionLocal()
        try:
            num = service.allocate_offer_letter_number(db, year=2026)
            db.commit()
            return num
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        numbers = list(pool.map(worker, range(6)))

    assert len(set(numbers)) == 6
    assert sorted(numbers) == [f"IVT/OL/2026/{i:04d}" for i in range(1, 7)]


def test_email_sent_only_on_real_status_change_and_tpo_handling(monkeypatch):
    sent_calls: list[dict] = []

    def fake_send_mime(**kwargs):
        sent_calls.append(kwargs)

    monkeypatch.setattr(email_helpers, "_send_mime_message", fake_send_mime)
    token = _get_admin_token()
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Valid tpo_email present -> sends to student + TPO with PDF attachment
    sub_with_tpo = _create_submission(
        email="with.tpo@example.com",
        tpo_email="placement.cell@college.edu",
    )
    r_issue = client.patch(
        f"/api/admin/offer-letters/{sub_with_tpo['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert r_issue.status_code == 200
    assert len(sent_calls) == 1
    assert sent_calls[0]["recipients"] == ["with.tpo@example.com", "placement.cell@college.edu"]
    assert sent_calls[0]["attachment_bytes"].startswith(b"%PDF-1.")
    assert r_issue.json()["email_sent_at"] is not None
    assert "placement.cell@college.edu" in (r_issue.json()["email_recipients"] or "")

    # Saving same status again does NOT send duplicate email
    r_same = client.patch(
        f"/api/admin/offer-letters/{sub_with_tpo['id']}/status",
        headers=headers,
        json={"status": "issued", "admin_notes": "Saved twice"},
    )
    assert r_same.status_code == 200
    assert len(sent_calls) == 1

    # 2. Missing tpo_email -> sends only to student
    sub_no_tpo = _create_submission(email="no.tpo@example.com", tpo_email=None)
    client.patch(
        f"/api/admin/offer-letters/{sub_no_tpo['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert len(sent_calls) == 2
    assert sent_calls[1]["recipients"] == ["no.tpo@example.com"]

    # 3. Invalid tpo_email -> skipped, sends only to student
    sub_bad_tpo = _create_submission(email="bad.tpo@example.com", tpo_email="invalid-tpo-addr")
    client.patch(
        f"/api/admin/offer-letters/{sub_bad_tpo['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert len(sent_calls) == 3
    assert sent_calls[2]["recipients"] == ["bad.tpo@example.com"]

    # 4. needs_correction -> sends HTML-escaped note & /offer-letter link; repeat save sends 0 extra
    sub_corr = _create_submission(email="corr@example.com", full_name="<b>Riya</b>")
    r_corr = client.patch(
        f"/api/admin/offer-letters/{sub_corr['id']}/status",
        headers=headers,
        json={"status": "needs_correction", "admin_notes": "<script>alert(1)</script> Fix UID"},
    )
    assert r_corr.status_code == 200
    assert len(sent_calls) == 4
    html_body = sent_calls[3]["html_body"]
    assert "<script>alert(1)</script>" not in html_body
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body
    assert "/offer-letter" in html_body

    client.patch(
        f"/api/admin/offer-letters/{sub_corr['id']}/status",
        headers=headers,
        json={"status": "needs_correction", "admin_notes": "Still waiting"},
    )
    assert len(sent_calls) == 4


def test_email_failure_does_not_block_status_change_and_resend(monkeypatch):
    def fail_smtp(**kwargs):
        raise RuntimeError("SMTP relay timed out")

    monkeypatch.setattr(email_helpers, "_send_mime_message", fail_smtp)
    token = _get_admin_token()
    headers = {"Authorization": f"Bearer {token}"}

    sub = _create_submission(email="failmail@example.com")
    res = client.patch(
        f"/api/admin/offer-letters/{sub['id']}/status",
        headers=headers,
        json={"status": "issued"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "issued"
    assert body["offer_letter_number"].startswith("IVT/OL/")
    assert body["email_sent_at"] is None
    assert "SMTP relay timed out" in (body["email_error"] or "")
    assert "Resend Email" in (body["email_warning"] or "")

    # Recover SMTP and retry via resend-email endpoint
    monkeypatch.setattr(email_helpers, "_send_mime_message", lambda **kwargs: None)
    resend = client.post(
        f"/api/admin/offer-letters/{sub['id']}/resend-email",
        headers=headers,
    )
    assert resend.status_code == 200
    assert resend.json()["email_error"] is None
    assert resend.json()["email_warning"] is None
    assert resend.json()["email_sent_at"] is not None


def test_student_pdf_ownership_and_admin_auth(monkeypatch):
    monkeypatch.setattr(email_helpers, "_send_mime_message", lambda **kwargs: None)
    admin_token = _get_admin_token()
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    sub = _create_submission(email="owner.student@example.com")
    req_id = sub["id"]

    # Unauthenticated student download -> 401
    assert client.get(f"/api/offer-letters/{req_id}/pdf").status_code == 401

    owner_token = create_access_token({"sub": "owner.student@example.com", "role": "user"})
    other_token = create_access_token({"sub": "other.student@example.com", "role": "user"})

    # Another student -> 403
    r_other = client.get(
        f"/api/offer-letters/{req_id}/pdf",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert r_other.status_code == 403

    # Owner while still pending -> 409
    r_not_issued = client.get(
        f"/api/offer-letters/{req_id}/pdf",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert r_not_issued.status_code == 409

    # Student cannot hit admin endpoints
    assert (
        client.get(
            "/api/admin/offer-letters/pending-count",
            headers={"Authorization": f"Bearer {owner_token}"},
        ).status_code
        in (401, 403)
    )
    assert (
        client.get(
            f"/api/admin/offer-letters/{req_id}/pdf",
            headers={"Authorization": f"Bearer {owner_token}"},
        ).status_code
        in (401, 403)
    )

    # Admin issues -> owner can download PDF
    client.patch(
        f"/api/admin/offer-letters/{req_id}/status",
        headers=admin_headers,
        json={"status": "issued"},
    )
    r_owner_ok = client.get(
        f"/api/offer-letters/{req_id}/pdf",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert r_owner_ok.status_code == 200
    assert r_owner_ok.headers["content-type"] == "application/pdf"
    assert r_owner_ok.content.startswith(b"%PDF-1.")


def test_pending_count_endpoint_and_updates(monkeypatch):
    monkeypatch.setattr(email_helpers, "_send_mime_message", lambda **kwargs: None)
    admin_token = _get_admin_token()
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    c0 = client.get("/api/admin/offer-letters/pending-count", headers=admin_headers)
    assert c0.status_code == 200
    assert c0.json()["pending_count"] == 0

    s1 = _create_submission(email="p1@example.com")
    _create_submission(email="p2@example.com")

    c2 = client.get("/api/admin/offer-letters/pending-count", headers=admin_headers)
    assert c2.json()["pending_count"] == 2

    client.patch(
        f"/api/admin/offer-letters/{s1['id']}/status",
        headers=admin_headers,
        json={"status": "issued"},
    )
    c1 = client.get("/api/admin/offer-letters/pending-count", headers=admin_headers)
    assert c1.json()["pending_count"] == 1


def test_pdf_handles_real_photo_missing_photo_and_long_addresses():
    photo_filename = f"test_valid_{uuid.uuid4().hex[:8]}.png"
    photo_path = _make_sample_png_file(photo_filename)
    try:
        db = SessionLocal()
        rec_with_photo = OfferLetterRequest(
            full_name="Ananya Verma & <Special> Co.",
            email="ananya@example.com",
            phone="+91 9811122233",
            student_address="Floor 7, Tower-B, Emerald Residency Cooperative Housing Society, Behind Old Cantonment Road",
            city="Bengaluru",
            state="Karnataka",
            pincode="560001",
            passport_photo_url=f"/api/offer-letters/passport/{photo_filename}",
            college_uid="22CSE0098",
            college_name="Institute of Computer Sciences & Engineering <Autonomous>",
            college_address=(
                "Campus Block A-14, Ring Road Institutional Corridor, Near Outer Transit Terminal, "
                "Taluka Haveli, District Bengaluru Urban, Karnataka 560099, India"
            ),
            degree_branch="B.Tech CSE",
            year_of_study="Final Year",
            internship_domain="AI & Machine Learning Engineering",
            duration="3 Months",
            start_date="2026-06-01",
            end_date="2026-08-31",
            internship_mode="Virtual / Remote",
            resume_filename="resume.pdf",
            status="issued",
            offer_letter_number="IVT/OL/2026/0042",
        )
        pdf_valid = pdf_service.build_offer_letter_pdf_bytes(rec_with_photo)
        reader_valid = PdfReader(io.BytesIO(pdf_valid))
        assert len(reader_valid.pages) == 1
        extracted = reader_valid.pages[0].extract_text() or ""
        assert "IVT/OL/2026/0042" in extracted
        assert "22CSE0098" in extracted
        assert "Ananya Verma" in extracted

        # Missing photo + extreme 260-char addresses
        rec_long = OfferLetterRequest(
            full_name="Candidate LongAddress",
            email="long@example.com",
            phone="+91 9000011111",
            student_address="Apt 909, " + ("Very Long Street Name Section " * 7),
            city="Hyderabad",
            state="Telangana",
            pincode="500081",
            passport_photo_url="/api/offer-letters/passport/does_not_exist_123.png",
            college_uid="22IT5544",
            college_name="National Institute of Advanced Computing & Digital Technologies",
            college_address="Plot 101, " + ("Academic Innovation District Boulevard " * 6),
            degree_branch="B.Tech IT",
            year_of_study="3rd Year",
            internship_domain="Full Stack Web Development",
            duration="6 Months",
            start_date="2026-07-01",
            end_date="2026-12-31",
            internship_mode="Hybrid",
            resume_filename="resume.pdf",
            status="issued",
            offer_letter_number="IVT/OL/2026/0043",
        )
        pdf_long = pdf_service.build_offer_letter_pdf_bytes(rec_long)
        reader_long = PdfReader(io.BytesIO(pdf_long))
        assert len(reader_long.pages) == 1
        db.close()
    finally:
        if os.path.exists(photo_path):
            os.remove(photo_path)


def test_admin_only_direct_issue_endpoint(monkeypatch):
    monkeypatch.setattr(email_helpers, "_send_mime_message", lambda **kwargs: None)
    student_token = create_access_token({"sub": "student@example.com", "role": "user"})
    payload = {
        "full_name": "Karan Patel",
        "email": "karan@example.com",
        "phone": "+91 9876543210",
        "college_name": "COEP Pune",
        "internship_domain": "Python Development & Automation",
        "duration": "2 Months",
        "start_date": "2026-06-01",
        "end_date": "2026-07-31",
        "internship_mode": "Virtual / Remote",
    }

    assert client.post("/api/admin/offer-letters/issue", json=payload).status_code == 401
    assert (
        client.post(
            "/api/admin/offer-letters/issue",
            headers={"Authorization": f"Bearer {student_token}"},
            json=payload,
        ).status_code
        in (401, 403)
    )

    admin_token = _get_admin_token()
    res = client.post(
        "/api/admin/offer-letters/issue",
        headers={"Authorization": f"Bearer {admin_token}"},
        json=payload,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "issued"
    assert body["offer_letter_number"].startswith("IVT/OL/")
    assert body["email_sent_at"] is not None
