"""Automated tests for Security Hardening, Network Scaling/Caching, and Automation Scheduler."""

import os
import time

import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_app.db"

from app.core import cache as cache_mod  # noqa: E402
from app.core import resilience as resilience_mod  # noqa: E402
from app.core import security_middleware as sec_mod  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from app.shared.database import Base, SessionLocal, engine as shared_engine, get_db, get_pool_metrics  # noqa: E402


def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_db():
    app.dependency_overrides[get_db] = override_get_db
    sec_mod.reset_security_state()
    cache_mod.response_cache.clear()
    Base.metadata.create_all(bind=shared_engine)
    from app.seed import seed_db

    seed_db()
    yield
    sec_mod.reset_security_state()
    cache_mod.response_cache.clear()
    Base.metadata.drop_all(bind=shared_engine)


client = TestClient(app)


def _get_admin_token() -> str:
    res = client.post(
        "/api/auth/login",
        data={"username": "admin@internvision.tech", "password": "Admin@123456"},
    )
    assert res.status_code == 200
    return res.json()["access_token"]


def test_security_headers_and_https_hsts():
    res = client.get("/api/health/live", headers={"X-Forwarded-Proto": "https"})
    assert res.status_code == 200
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert res.headers.get("Permissions-Policy") == "camera=(), microphone=(), geolocation=()"
    assert res.headers.get("Cross-Origin-Opener-Policy") == "same-origin-allow-popups"
    assert "max-age=31536000" in (res.headers.get("Strict-Transport-Security") or "")


def test_request_body_size_limit_returns_413(monkeypatch):
    monkeypatch.setattr(settings, "MAX_REQUEST_BODY_BYTES", 1024)
    res = client.post(
        "/api/auth/login",
        content=b"x" * 2048,
        headers={"Content-Type": "application/json", "Content-Length": "2048"},
    )
    assert res.status_code == 413
    assert res.headers.get("X-Content-Type-Options") == "nosniff"


def test_sliding_window_rate_limit_and_health_exemption(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_GLOBAL_PER_MIN", 3)

    for expected_remaining in (2, 1, 0):
        ok_res = client.get("/api/courses")
        assert ok_res.status_code == 200
        assert ok_res.headers.get("X-RateLimit-Limit") == "3"
        assert ok_res.headers.get("X-RateLimit-Remaining") == str(expected_remaining)

    blocked = client.get("/api/courses")
    assert blocked.status_code == 429
    assert int(blocked.headers.get("Retry-After", "0")) >= 1

    # Liveness/readiness probes remain exempt even under traffic spike
    health = client.get("/api/health/live")
    assert health.status_code == 200


def test_admin_login_bruteforce_lockout_and_recovery(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_LOCKOUT_THRESHOLD", 3)
    monkeypatch.setattr(settings, "AUTH_LOCKOUT_SECONDS", 60)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_PER_MIN", 100)

    for _ in range(2):
        r = client.post(
            "/api/auth/login",
            data={"username": "admin@internvision.tech", "password": "wrong-password"},
        )
        assert r.status_code == 401

    # 3rd failure locks immediately with 429 + Retry-After
    r_lock = client.post(
        "/api/auth/login",
        data={"username": "admin@internvision.tech", "password": "wrong-password"},
    )
    assert r_lock.status_code == 429
    assert int(r_lock.headers.get("Retry-After", "0")) > 0

    # Even valid password stays blocked during active lockout
    r_still_locked = client.post(
        "/api/auth/login",
        data={"username": "admin@internvision.tech", "password": "Admin@123456"},
    )
    assert r_still_locked.status_code == 429

    # Reset clears lockout and allows valid sign-in
    sec_mod.login_guard.reset()
    r_ok = client.post(
        "/api/auth/login",
        data={"username": "admin@internvision.tech", "password": "Admin@123456"},
    )
    assert r_ok.status_code == 200


def test_cors_blocks_untrusted_origin_and_allows_trusted():
    r_good = client.get("/api/courses", headers={"Origin": "https://internvision.tech"})
    assert r_good.status_code == 200
    assert r_good.headers.get("Access-Control-Allow-Origin") == "https://internvision.tech"

    r_vercel = client.get("/api/courses", headers={"Origin": "https://iv-git-preview.vercel.app"})
    assert r_vercel.headers.get("Access-Control-Allow-Origin") == "https://iv-git-preview.vercel.app"

    r_evil = client.get("/api/courses", headers={"Origin": "https://evil-attacker.example"})
    assert r_evil.headers.get("Access-Control-Allow-Origin") is None


def test_response_cache_etag_304_invalidation_and_gzip(monkeypatch):
    monkeypatch.setattr(settings, "RESPONSE_CACHE_ENABLED", True)

    r1 = client.get("/api/courses", headers={"Accept-Encoding": "gzip"})
    assert r1.status_code == 200
    assert r1.headers.get("X-Cache") == "MISS"
    etag = r1.headers.get("ETag")
    assert etag

    r2 = client.get("/api/courses")
    assert r2.status_code == 200
    assert r2.headers.get("X-Cache") == "HIT"
    assert r2.headers.get("ETag") == etag

    r304 = client.get("/api/courses", headers={"If-None-Match": etag})
    assert r304.status_code == 304

    # Creating a course invalidates cached courses list
    token = _get_admin_token()
    create_res = client.post(
        "/api/courses",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "System Scalability Engineering",
            "slug": "system-scalability-engineering",
            "description": "Learn caching, rate limiting, and distributed resilience.",
            "price_inr": 1,
            "duration": "6 Weeks",
            "level": "Advanced",
            "technologies": ["FastAPI", "PostgreSQL", "Docker"],
            "is_published": True,
        },
    )
    assert create_res.status_code == 201
    r3 = client.get("/api/courses")
    assert r3.status_code == 200
    assert r3.headers.get("X-Cache") == "MISS"
    assert any(c["slug"] == "system-scalability-engineering" for c in r3.json())


def test_circuit_breaker_lifecycle_and_db_pool_metrics():
    cb = resilience_mod.CircuitBreaker("test_dep", failure_threshold=2, recovery_timeout=1.0)
    assert cb.allow_request() is True

    cb.record_failure(RuntimeError("timeout 1"))
    assert cb.state == "CLOSED"

    cb.record_failure(RuntimeError("timeout 2"))
    assert cb.state == "OPEN"
    assert cb.allow_request() is False

    # Move opened_at backward beyond recovery_timeout to transition to HALF_OPEN
    cb.opened_at = time.monotonic() - 2.0
    assert cb.allow_request() is True
    assert cb.state == "HALF_OPEN"

    cb.record_success()
    assert cb.state == "CLOSED"

    pool = get_pool_metrics()
    assert pool["dialect"] == "sqlite"


def test_system_metrics_admin_health_and_automation_triggers():
    pub = client.get("/api/health/metrics")
    assert pub.status_code == 200
    pub_json = pub.json()
    assert pub_json["status"] == "ok"
    assert "database_pool" in pub_json
    assert "cache" in pub_json

    # Unauthenticated cannot access admin telemetry or automation triggers
    assert client.get("/api/admin/system/health").status_code == 401
    assert client.post("/api/admin/system/automation/db_health_and_pool_probe/run").status_code == 401

    token = _get_admin_token()
    hdr = {"Authorization": f"Bearer {token}"}

    sys_res = client.get("/api/admin/system/health", headers=hdr)
    assert sys_res.status_code == 200
    body = sys_res.json()
    assert "security" in body and "network" in body and "automation" in body
    assert len(body["automation"]["jobs"]) >= 4

    run_res = client.post(
        "/api/admin/system/automation/security_and_cache_sweep/run",
        headers=hdr,
    )
    assert run_res.status_code == 200
    assert run_res.json()["job"]["last_status"] == "ok"
    assert run_res.json()["job"]["run_count"] >= 1

    unknown_res = client.post("/api/admin/system/automation/nonexistent_job/run", headers=hdr)
    assert unknown_res.status_code == 404

    flush_res = client.post("/api/admin/system/cache/flush", headers=hdr)
    assert flush_res.status_code == 200
    assert flush_res.json()["cache"]["entries"] == 0
