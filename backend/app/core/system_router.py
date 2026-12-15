"""System observability, security telemetry, network pool metrics, and automation endpoints."""

from __future__ import annotations

import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from app.auth.models import Admin
from app.core.automation import automation_scheduler
from app.core.cache import response_cache
from app.core.config import settings
from app.core.resilience import resilience_registry
from app.core.security_middleware import get_security_telemetry
from app.shared.database import get_pool_metrics
from app.shared.dependencies import require_permission

router = APIRouter(tags=["System Security & Automation"])

_PROCESS_START_MONOTONIC = time.monotonic()


@router.get("/health/metrics")
def public_runtime_metrics():
    """Lightweight runtime observability endpoint for load balancers and uptime monitors."""
    return {
        "status": "ok",
        "environment": settings.ENVIRONMENT,
        "uptime_seconds": round(time.monotonic() - _PROCESS_START_MONOTONIC, 2),
        "database_pool": get_pool_metrics(),
        "cache": response_cache.stats(),
        "rate_limiter": get_security_telemetry()["rate_limiter"],
        "automation_running": automation_scheduler.snapshot()["running"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/admin/system/health")
def admin_system_health(
    current_admin: Admin = Depends(require_permission("settings")),
):
    """Comprehensive admin telemetry for security, network scaling, circuit breakers, and automation."""
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "environment": settings.ENVIRONMENT,
        "uptime_seconds": round(time.monotonic() - _PROCESS_START_MONOTONIC, 2),
        "security": get_security_telemetry(),
        "network": {
            "gzip_min_bytes": int(getattr(settings, "GZIP_MIN_BYTES", 500)),
            "database_pool": get_pool_metrics(),
            "response_cache": response_cache.stats(),
            "circuit_breakers": resilience_registry.snapshots(),
        },
        "automation": automation_scheduler.snapshot(),
    }


@router.post("/admin/system/automation/{job_name}/run")
async def admin_trigger_automation_job(
    job_name: str,
    current_admin: Admin = Depends(require_permission("settings")),
):
    """Trigger a registered background maintenance job immediately."""
    try:
        result = await automation_scheduler.execute_job(job_name)
        return {"success": True, "job": result}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/admin/system/cache/flush")
def admin_flush_response_cache(
    current_admin: Admin = Depends(require_permission("settings")),
):
    """Flush cached public API responses immediately."""
    response_cache.clear()
    return {"success": True, "cache": response_cache.stats()}
