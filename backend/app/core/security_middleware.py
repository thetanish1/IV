"""Security headers, bounded sliding-window rate limiting, payload guards, and brute-force lockout."""

from __future__ import annotations

import logging
import math
import threading
import time
from collections import OrderedDict, deque
from datetime import datetime, timezone
from typing import Any, Deque, Optional

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.config import settings

logger = logging.getLogger("app.security")

_HEALTH_PATHS = {
    "/",
    "/health",
    "/health/live",
    "/health/ready",
    "/health/metrics",
    "/api/health",
    "/api/health/live",
    "/api/health/ready",
    "/api/health/metrics",
}

_SECURITY_EVENTS: Deque[dict[str, Any]] = deque(maxlen=200)
_EVENTS_LOCK = threading.Lock()


def _mask_email(email: Optional[str]) -> str:
    if not email or "@" not in email:
        return "anonymous"
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else local[:1]
    return f"{prefix}***@{domain}"


def record_security_event(event_type: str, path: str, client_ip: str, detail: str) -> None:
    """Append a structured, PII-safe security event to the bounded telemetry ring buffer."""
    with _EVENTS_LOCK:
        _SECURITY_EVENTS.appendleft(
            {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "type": event_type,
                "path": path,
                "client_ip": client_ip,
                "detail": detail,
            }
        )


def get_client_ip(request: Request) -> str:
    """Resolve client IP honoring X-Forwarded-For only when TRUSTED_PROXY_HEADERS is enabled."""
    if getattr(settings, "TRUSTED_PROXY_HEADERS", True):
        forwarded = request.headers.get("X-Forwarded-For") or request.headers.get("CF-Connecting-IP")
        if forwarded:
            first_ip = forwarded.split(",")[0].strip()
            if first_ip:
                return first_ip[:64]
    return request.client.host if request.client else "unknown"


class BoundedSlidingWindowLimiter:
    """Thread-safe, memory-bounded sliding window rate limiter keyed by (bucket, client_ip)."""

    def __init__(self, max_clients: int = 10000):
        self.max_clients = max_clients
        self._lock = threading.Lock()
        self._buckets: OrderedDict[tuple[str, str], Deque[float]] = OrderedDict()
        self.total_allowed = 0
        self.total_blocked = 0

    def check(self, bucket: str, client_ip: str, limit: int, window_seconds: int = 60) -> tuple[bool, int, int]:
        """Return (allowed, remaining, retry_after_seconds)."""
        if limit <= 0:
            with self._lock:
                self.total_allowed += 1
            return True, 0, 0

        now = time.monotonic()
        cutoff = now - window_seconds
        key = (bucket, client_ip)

        with self._lock:
            q = self._buckets.get(key)
            if q is None:
                while len(self._buckets) >= self.max_clients:
                    self._buckets.popitem(last=False)
                q = deque()
                self._buckets[key] = q
            else:
                self._buckets.move_to_end(key)

            while q and q[0] <= cutoff:
                q.popleft()

            if len(q) >= limit:
                oldest = q[0]
                retry_after = max(1, math.ceil(window_seconds - (now - oldest)))
                self.total_blocked += 1
                return False, 0, retry_after

            q.append(now)
            remaining = max(0, limit - len(q))
            self.total_allowed += 1
            return True, remaining, 0

    def sweep_expired(self, window_seconds: int = 60) -> int:
        cutoff = time.monotonic() - window_seconds
        removed = 0
        with self._lock:
            stale_keys = []
            for key, q in self._buckets.items():
                while q and q[0] <= cutoff:
                    q.popleft()
                if not q:
                    stale_keys.append(key)
            for k in stale_keys:
                self._buckets.pop(k, None)
                removed += 1
        return removed

    def stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "tracked_clients": len(self._buckets),
                "max_clients": self.max_clients,
                "total_allowed": self.total_allowed,
                "total_blocked": self.total_blocked,
            }

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
            self.total_allowed = 0
            self.total_blocked = 0


class LoginLockoutTracker:
    """Brute-force protection tracking failed authentication attempts per (client_ip, email)."""

    def __init__(self, max_entries: int = 5000):
        self.max_entries = max_entries
        self._lock = threading.Lock()
        self._failures: OrderedDict[tuple[str, str], dict[str, Any]] = OrderedDict()
        self.total_lockouts = 0

    def is_locked(self, client_ip: str, email: str) -> int:
        key = (client_ip, (email or "").strip().lower())
        now = time.monotonic()
        with self._lock:
            entry = self._failures.get(key)
            if not entry:
                return 0
            locked_until = float(entry.get("locked_until", 0.0))
            if locked_until > now:
                return max(1, math.ceil(locked_until - now))
            if locked_until and locked_until <= now:
                self._failures.pop(key, None)
            return 0

    def record_failure(self, client_ip: str, email: str) -> int:
        threshold = max(1, int(getattr(settings, "AUTH_LOCKOUT_THRESHOLD", 8)))
        lock_seconds = max(10, int(getattr(settings, "AUTH_LOCKOUT_SECONDS", 300)))
        clean_email = (email or "").strip().lower()
        key = (client_ip, clean_email)
        now = time.monotonic()

        with self._lock:
            entry = self._failures.get(key)
            if not entry:
                while len(self._failures) >= self.max_entries:
                    self._failures.popitem(last=False)
                entry = {"count": 0, "first_at": now, "locked_until": 0.0}
                self._failures[key] = entry
            else:
                self._failures.move_to_end(key)

            # Reset counter if failures are spread far apart (> lock window * 2)
            if now - entry["first_at"] > lock_seconds * 2:
                entry["count"] = 0
                entry["first_at"] = now

            entry["count"] += 1
            if entry["count"] >= threshold:
                entry["locked_until"] = now + lock_seconds
                self.total_lockouts += 1
                record_security_event(
                    "auth_lockout",
                    "/api/auth/login",
                    client_ip,
                    f"Locked account {_mask_email(clean_email)} after {entry['count']} failures for {lock_seconds}s",
                )
                return lock_seconds
            return 0

    def record_success(self, client_ip: str, email: str) -> None:
        key = (client_ip, (email or "").strip().lower())
        with self._lock:
            self._failures.pop(key, None)

    def sweep_expired(self) -> int:
        now = time.monotonic()
        lock_seconds = max(10, int(getattr(settings, "AUTH_LOCKOUT_SECONDS", 300)))
        removed = 0
        with self._lock:
            stale = []
            for key, entry in self._failures.items():
                locked_until = float(entry.get("locked_until", 0.0))
                if (locked_until and locked_until <= now) or (now - entry["first_at"] > lock_seconds * 2):
                    stale.append(key)
            for k in stale:
                self._failures.pop(k, None)
                removed += 1
        return removed

    def stats(self) -> dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            active_locks = sum(1 for v in self._failures.values() if v.get("locked_until", 0.0) > now)
            return {
                "tracked_pairs": len(self._failures),
                "active_lockouts": active_locks,
                "total_lockouts": self.total_lockouts,
                "threshold": int(getattr(settings, "AUTH_LOCKOUT_THRESHOLD", 8)),
                "lockout_seconds": int(getattr(settings, "AUTH_LOCKOUT_SECONDS", 300)),
            }

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()
            self.total_lockouts = 0


rate_limiter = BoundedSlidingWindowLimiter()
login_guard = LoginLockoutTracker()


def _apply_security_headers(response: Response, request: Request) -> None:
    if not getattr(settings, "SECURITY_HEADERS_ENABLED", True):
        return
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault("X-XSS-Protection", "1; mode=block")
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
    proto = request.headers.get("X-Forwarded-Proto", request.url.scheme)
    if str(proto).lower() == "https":
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )


def _resolve_rate_bucket(request: Request) -> tuple[str, int]:
    path = request.url.path.lower()
    if path.startswith("/api"):
        path = path[4:] or "/"

    if path.startswith("/auth/") and path not in ("/auth/me",):
        return "auth", int(getattr(settings, "RATE_LIMIT_AUTH_PER_MIN", 120))

    if request.method in ("POST", "PUT", "PATCH") and (
        path.startswith("/offer-letters")
        or path.startswith("/internship/apply")
        or path.startswith("/contact")
        or path.startswith("/sessions/")
    ):
        return "write", int(getattr(settings, "RATE_LIMIT_WRITE_PER_MIN", 180))

    return "global", int(getattr(settings, "RATE_LIMIT_GLOBAL_PER_MIN", 1000))


class SecurityHeadersAndRateLimitMiddleware(BaseHTTPMiddleware):
    """Enforces payload limits, sliding-window rate limits, and OWASP security headers."""

    async def dispatch(self, request: Request, call_next) -> Response:
        client_ip = get_client_ip(request)

        # 1. Payload size guard via Content-Length before reading large bodies
        max_bytes = int(getattr(settings, "MAX_REQUEST_BODY_BYTES", 16 * 1024 * 1024))
        raw_cl = request.headers.get("Content-Length")
        if raw_cl and max_bytes > 0:
            try:
                content_length = int(raw_cl)
            except ValueError:
                content_length = -1
            if content_length < 0 or content_length > max_bytes:
                record_security_event(
                    "payload_rejected",
                    request.url.path,
                    client_ip,
                    f"Rejected Content-Length={raw_cl} (limit={max_bytes})",
                )
                resp = JSONResponse(
                    status_code=413,
                    content={"detail": f"Request payload exceeds limit of {max_bytes // (1024 * 1024)} MB."},
                )
                _apply_security_headers(resp, request)
                return resp

        # 2. Rate limiting (skip CORS preflight and readiness/liveness probes)
        rate_header_limit = 0
        rate_header_remaining = 0
        if (
            getattr(settings, "RATE_LIMIT_ENABLED", True)
            and request.method != "OPTIONS"
            and request.url.path not in _HEALTH_PATHS
        ):
            bucket, limit = _resolve_rate_bucket(request)
            allowed, remaining, retry_after = rate_limiter.check(bucket, client_ip, limit, window_seconds=60)
            rate_header_limit = limit
            rate_header_remaining = remaining
            if not allowed:
                record_security_event(
                    "rate_limited",
                    request.url.path,
                    client_ip,
                    f"Bucket '{bucket}' exceeded limit={limit}/min",
                )
                resp = JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests. Please slow down and try again shortly."},
                    headers={
                        "Retry-After": str(retry_after),
                        "X-RateLimit-Limit": str(limit),
                        "X-RateLimit-Remaining": "0",
                    },
                )
                _apply_security_headers(resp, request)
                return resp

        response = await call_next(request)
        if rate_header_limit > 0:
            response.headers.setdefault("X-RateLimit-Limit", str(rate_header_limit))
            response.headers.setdefault("X-RateLimit-Remaining", str(rate_header_remaining))
        _apply_security_headers(response, request)
        return response


def get_security_telemetry() -> dict[str, Any]:
    with _EVENTS_LOCK:
        recent_events = list(_SECURITY_EVENTS)[:25]
    return {
        "security_headers_enabled": bool(getattr(settings, "SECURITY_HEADERS_ENABLED", True)),
        "rate_limit_enabled": bool(getattr(settings, "RATE_LIMIT_ENABLED", True)),
        "max_request_body_bytes": int(getattr(settings, "MAX_REQUEST_BODY_BYTES", 16 * 1024 * 1024)),
        "rate_limiter": rate_limiter.stats(),
        "login_guard": login_guard.stats(),
        "recent_events": recent_events,
    }


def reset_security_state() -> None:
    """Clear in-memory security counters and lockouts (primarily for automated tests)."""
    rate_limiter.reset()
    login_guard.reset()
    with _EVENTS_LOCK:
        _SECURITY_EVENTS.clear()
