"""Network resilience utilities: thread-safe Circuit Breaker and jittered retry helpers."""

from __future__ import annotations

import random
import threading
import time
from typing import Any, Callable, Dict, TypeVar

T = TypeVar("T")


class CircuitBreakerOpenError(RuntimeError):
    """Raised when a protected downstream dependency is temporarily short-circuited."""


class CircuitBreaker:
    """Thread-safe CLOSED -> OPEN -> HALF_OPEN state machine."""

    def __init__(
        self,
        name: str,
        failure_threshold: int = 5,
        recovery_timeout: float = 30.0,
    ):
        self.name = name
        self.failure_threshold = max(1, failure_threshold)
        self.recovery_timeout = max(1.0, recovery_timeout)
        self._lock = threading.Lock()
        self.state = "CLOSED"
        self.failure_count = 0
        self.success_count = 0
        self.opened_at = 0.0
        self.last_error: str | None = None

    def allow_request(self) -> bool:
        with self._lock:
            if self.state == "CLOSED":
                return True
            if self.state == "OPEN":
                if (time.monotonic() - self.opened_at) >= self.recovery_timeout:
                    self.state = "HALF_OPEN"
                    return True
                return False
            # HALF_OPEN allows probe calls
            return True

    def record_success(self) -> None:
        with self._lock:
            self.failure_count = 0
            self.success_count += 1
            self.last_error = None
            self.state = "CLOSED"

    def record_failure(self, exc: OptionalException | Any = None) -> None:
        with self._lock:
            self.failure_count += 1
            self.last_error = str(exc) if exc else self.last_error
            if self.state == "HALF_OPEN" or self.failure_count >= self.failure_threshold:
                self.state = "OPEN"
                self.opened_at = time.monotonic()

    def call(self, fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        if not self.allow_request():
            raise CircuitBreakerOpenError(
                f"Circuit breaker '{self.name}' is OPEN; skipping downstream call."
            )
        try:
            result = fn(*args, **kwargs)
            self.record_success()
            return result
        except Exception as exc:
            self.record_failure(exc)
            raise

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            remaining = 0.0
            if self.state == "OPEN":
                remaining = max(0.0, round(self.recovery_timeout - (time.monotonic() - self.opened_at), 2))
            return {
                "name": self.name,
                "state": self.state,
                "failure_count": self.failure_count,
                "success_count": self.success_count,
                "failure_threshold": self.failure_threshold,
                "recovery_remaining_s": remaining,
                "last_error": self.last_error,
            }


OptionalException = Exception


def retry_with_backoff(
    fn: Callable[..., T],
    *args: Any,
    retries: int = 3,
    base_delay_s: float = 0.15,
    max_delay_s: float = 2.5,
    **kwargs: Any,
) -> T:
    """Execute fn synchronously with exponential backoff + full jitter."""
    last_exc: Exception | None = None
    for attempt in range(max(1, retries)):
        try:
            return fn(*args, **kwargs)
        except Exception as exc:
            last_exc = exc
            if attempt >= retries - 1:
                break
            cap = min(max_delay_s, base_delay_s * (2 ** attempt))
            time.sleep(random.uniform(0.05, cap))
    assert last_exc is not None
    raise last_exc


class ResilienceRegistry:
    """Registry holding circuit breakers for core downstream services."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._breakers: Dict[str, CircuitBreaker] = {
            "smtp_relay": CircuitBreaker("smtp_relay", failure_threshold=5, recovery_timeout=60.0),
            "cloudinary_cdn": CircuitBreaker("cloudinary_cdn", failure_threshold=4, recovery_timeout=45.0),
            "cashfree_gateway": CircuitBreaker("cashfree_gateway", failure_threshold=5, recovery_timeout=30.0),
        }

    def get(self, name: str) -> CircuitBreaker:
        with self._lock:
            if name not in self._breakers:
                self._breakers[name] = CircuitBreaker(name)
            return self._breakers[name]

    def snapshots(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            return {k: b.snapshot() for k, b in self._breakers.items()}


resilience_registry = ResilienceRegistry()
