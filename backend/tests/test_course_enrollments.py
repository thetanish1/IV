"""Tests for GET /api/admin/registrations data mapping, batching, and auth."""

import os
import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_app.db"

from app.courses.models import Course, CourseRegistration  # noqa: E402
from app.main import app  # noqa: E402
from app.payments.models import Payment  # noqa: E402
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


def test_admin_registrations_requires_admin_auth():
    assert client.get("/api/admin/registrations").status_code == 401

    student_token = create_access_token({"sub": "student@example.com", "role": "user"})
    res_student = client.get(
        "/api/admin/registrations",
        headers={"Authorization": f"Bearer {student_token}"},
    )
    assert res_student.status_code in (401, 403)


def test_admin_registrations_returns_paid_free_and_missing_payment_fields():
    db = SessionLocal()
    try:
        paid_course = Course(
            title="Distributed Systems Bootcamp",
            slug="distributed-systems-bootcamp",
            description="Production microservices and queues.",
            price_inr=1499,
            duration="8 Weeks",
            level="Intermediate",
            technologies=["FastAPI", "PostgreSQL"],
            is_published=True,
        )
        free_course = Course(
            title="Git & Linux Essentials",
            slug="git-linux-essentials",
            description="Free foundational track.",
            price_inr=0,
            duration="2 Weeks",
            level="Beginner",
            technologies=["Git", "Linux"],
            is_published=True,
        )
        db.add_all([paid_course, free_course])
        db.commit()
        db.refresh(paid_course)
        db.refresh(free_course)

        paid_reg = CourseRegistration(
            course_id=paid_course.id,
            student_name="Aarav Mehta",
            student_email="aarav.mehta@example.com",
            student_phone="+91 9820011223",
            status="approved",
        )
        free_reg = CourseRegistration(
            course_id=free_course.id,
            student_name="Diya Nair",
            student_email="diya.nair@example.com",
            student_phone="+91 9811122334",
            status="pending",
        )
        unpaid_paid_course_reg = CourseRegistration(
            course_id=paid_course.id,
            student_name="Kabir Sen",
            student_email="kabir.sen@example.com",
            student_phone="+91 9700011223",
            status="pending",
        )
        db.add_all([paid_reg, free_reg, unpaid_paid_course_reg])
        db.commit()
        db.refresh(paid_reg)
        db.refresh(free_reg)
        db.refresh(unpaid_paid_course_reg)

        # Older created attempt + newer captured payment -> settled payment should win
        db.add(
            Payment(
                registration_id=paid_reg.id,
                order_id="ord_attempt_old",
                amount_inr=1499,
                amount=1499.0,
                currency="INR",
                status="created",
                student_email=paid_reg.student_email,
                course_id=str(paid_course.id),
            )
        )
        db.add(
            Payment(
                registration_id=paid_reg.id,
                order_id="ord_settled_001",
                payment_id="pay_cf_99887766",
                cf_payment_id="pay_cf_99887766",
                amount_inr=1499,
                amount=1499.0,
                currency="INR",
                status="captured",
                student_email=paid_reg.student_email,
                course_id=str(paid_course.id),
            )
        )
        db.commit()
    finally:
        db.close()

    token = _get_admin_token()
    res = client.get(
        "/api/admin/registrations?limit=20",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    body = res.json()
    by_email = {item["student_email"]: item for item in body["items"]}

    paid_item = by_email["aarav.mehta@example.com"]
    assert paid_item["student_name"] == "Aarav Mehta"
    assert paid_item["student_phone"] == "+91 9820011223"
    assert paid_item["course_title"] == "Distributed Systems Bootcamp"
    assert paid_item["amount"] == 1499
    assert paid_item["transaction_id"] == "pay_cf_99887766"
    assert paid_item["is_free"] is False

    free_item = by_email["diya.nair@example.com"]
    assert free_item["student_name"] == "Diya Nair"
    assert free_item["course_title"] == "Git & Linux Essentials"
    assert free_item["is_free"] is True
    assert free_item["course_price_inr"] == 0
    assert free_item["amount"] is None
    assert free_item["transaction_id"] is None

    missing_pay_item = by_email["kabir.sen@example.com"]
    assert missing_pay_item["course_title"] == "Distributed Systems Bootcamp"
    assert missing_pay_item["is_free"] is False
    assert missing_pay_item["amount"] is None
    assert missing_pay_item["transaction_id"] is None
