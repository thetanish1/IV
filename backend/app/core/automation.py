"""In-process asynchronous automation scheduler for security sweeps, DB probing, and hygiene."""

from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional

from sqlalchemy import func, text
from starlette.concurrency import run_in_threadpool

from app.core.cache import response_cache
from app.core.config import settings
from app.core.security_middleware import login_guard, rate_limiter
from app.shared.database import SessionLocal, get_pool_metrics

logger = logging.getLogger("app.automation")


@dataclass
class AutomationJob:
    name: str
    description: str
    interval_seconds: int
    handler: Callable[[], str]
    last_run_at: Optional[str] = None
    last_monotonic: float = 0.0
    last_status: str = "idle"
    last_duration_ms: float = 0.0
    run_count: int = 0
    error_count: int = 0
    last_summary: str = "Scheduled and awaiting first run"
    last_error: Optional[str] = None


def _job_security_and_cache_sweep() -> str:
    removed_rl = rate_limiter.sweep_expired(window_seconds=60)
    removed_locks = login_guard.sweep_expired()
    removed_cache = response_cache.sweep_expired()
    return (
        f"Swept {removed_rl} stale rate buckets, "
        f"{removed_locks} expired auth lockouts, "
        f"{removed_cache} expired cache entries."
    )


def _job_db_health_and_pool_probe() -> str:
    t0 = time.perf_counter()
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
    finally:
        db.close()
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    pool = get_pool_metrics()
    if latency_ms > 1500:
        logger.warning("High DB probe latency detected: %sms", latency_ms)
    return f"DB reachable in {latency_ms}ms (dialect={pool.get('dialect')}, pool={pool.get('pool_class')})."


def _job_upload_temp_hygiene() -> str:
    uploads_root = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads"))
    if not os.path.isdir(uploads_root):
        return "Uploads directory not present; nothing to clean."
    now = time.time()
    cutoff = 24 * 3600
    removed = 0
    for root, _dirs, files in os.walk(uploads_root):
        for fname in files:
            if fname == ".gitkeep" or not fname.endswith(".tmp"):
                continue
            fpath = os.path.join(root, fname)
            try:
                st = os.stat(fpath)
                if st.st_size == 0 or (now - st.st_mtime) > cutoff:
                    os.remove(fpath)
                    removed += 1
            except OSError:
                continue
    return f"Temp upload sweep completed; removed {removed} orphaned .tmp artifacts."


def _job_operations_digest_audit() -> str:
    from app.internship.models import InternshipApplication
    from app.offer_letters.models import OfferLetterRequest

    db = SessionLocal()
    try:
        pending_apps = (
            db.query(func.count(InternshipApplication.id))
            .filter(InternshipApplication.status == "pending")
            .scalar()
            or 0
        )
        pending_ol = (
            db.query(func.count(OfferLetterRequest.id))
            .filter(OfferLetterRequest.status == "pending")
            .scalar()
            or 0
        )
        failed_ol_emails = (
            db.query(func.count(OfferLetterRequest.id))
            .filter(OfferLetterRequest.email_error.isnot(None))
            .scalar()
            or 0
        )
    finally:
        db.close()
    return (
        f"Queue audit: pending_apps={pending_apps}, "
        f"pending_offer_letters={pending_ol}, "
        f"failed_offer_emails={failed_ol_emails}."
    )


class AutomationScheduler:
    """Async background job runner managing periodic security, network, and operational tasks."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: Dict[str, AutomationJob] = {}
        self._task: Optional[asyncio.Task] = None
        self._stop_event: Optional[asyncio.Event] = None
        self.started_at: Optional[str] = None
        self._started_monotonic: float = time.monotonic()
        self._register_default_jobs()

    def _register_default_jobs(self) -> None:
        defaults = [
            AutomationJob(
                name="security_and_cache_sweep",
                description="Purges expired rate-limit keys, auth lockouts, and stale cache entries.",
                interval_seconds=60,
                handler=_job_security_and_cache_sweep,
            ),
            AutomationJob(
                name="db_health_and_pool_probe",
                description="Probes database responsiveness and captures SQLAlchemy pool health.",
                interval_seconds=60,
                handler=_job_db_health_and_pool_probe,
            ),
            AutomationJob(
                name="operations_digest_audit",
                description="Audits pending review queues and failed offer letter email deliveries.",
                interval_seconds=300,
                handler=_job_operations_digest_audit,
            ),
            AutomationJob(
                name="upload_temp_hygiene",
                description="Removes abandoned zero-byte or expired .tmp artifacts from uploads/.",
                interval_seconds=3600,
                handler=_job_upload_temp_hygiene,
            ),
        ]
        for job in defaults:
            self._jobs[job.name] = job

    async def execute_job(self, job_name: str) -> dict[str, Any]:
        job = self._jobs.get(job_name)
        if not job:
            raise KeyError(f"Unknown automation job: {job_name}")

        t0 = time.perf_counter()
        try:
            summary = await run_in_threadpool(job.handler)
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)
            with self._lock:
                job.run_count += 1
                job.last_monotonic = time.monotonic()
                job.last_run_at = datetime.now(timezone.utc).isoformat()
                job.last_status = "ok"
                job.last_duration_ms = duration_ms
                job.last_summary = summary
                job.last_error = None
        except Exception as exc:
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)
            logger.error("Automation job '%s' failed: %s", job_name, exc)
            with self._lock:
                job.run_count += 1
                job.error_count += 1
                job.last_monotonic = time.monotonic()
                job.last_run_at = datetime.now(timezone.utc).isoformat()
                job.last_status = "error"
                job.last_duration_ms = duration_ms
                job.last_error = str(exc)
        return self.job_snapshot(job)

    async def _loop(self) -> None:
        assert self._stop_event is not None
        tick = max(5, int(getattr(settings, "AUTOMATION_TICK_SECONDS", 60)))
        # Run a lightweight sweep shortly after startup so telemetry populates cleanly
        while not self._stop_event.is_set():
            now = time.monotonic()
            for name, job in list(self._jobs.items()):
                if self._stop_event.is_set():
                    break
                if job.last_monotonic == 0.0 or (now - job.last_monotonic) >= job.interval_seconds:
                    await self.execute_job(name)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=tick)
            except asyncio.TimeoutError:
                continue

    def start(self) -> None:
        if not getattr(settings, "AUTOMATION_ENABLED", True):
            return
        if self._task and not self._task.done():
            return
        self.started_at = datetime.now(timezone.utc).isoformat()
        self._started_monotonic = time.monotonic()
        self._stop_event = asyncio.Event()
        self._task = asyncio.create_task(self._loop(), name="internvision-automation-scheduler")
        logger.info("Automation scheduler started with %s registered jobs.", len(self._jobs))

    async def stop(self) -> None:
        if self._stop_event:
            self._stop_event.set()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        logger.info("Automation scheduler stopped cleanly.")

    def job_snapshot(self, job: AutomationJob) -> dict[str, Any]:
        with self._lock:
            return {
                "name": job.name,
                "description": job.description,
                "interval_seconds": job.interval_seconds,
                "run_count": job.run_count,
                "error_count": job.error_count,
                "last_run_at": job.last_run_at,
                "last_status": job.last_status,
                "last_duration_ms": job.last_duration_ms,
                "last_summary": job.last_summary,
                "last_error": job.last_error,
            }

    def snapshot(self) -> dict[str, Any]:
        running = bool(self._task and not self._task.done())
        uptime_s = round(time.monotonic() - self._started_monotonic, 1)
        return {
            "enabled": bool(getattr(settings, "AUTOMATION_ENABLED", True)),
            "running": running,
            "started_at": self.started_at,
            "uptime_seconds": uptime_s,
            "jobs": [self.job_snapshot(j) for j in self._jobs.values()],
        }


automation_scheduler = AutomationScheduler()
