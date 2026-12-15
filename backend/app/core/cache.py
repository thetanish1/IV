"""Thread-safe bounded LRU+TTL response cache with hit/miss/eviction metrics."""

from __future__ import annotations

import hashlib
import json
import threading
import time
from collections import OrderedDict
from typing import Any, Optional

from app.core.config import settings


class TTLCache:
    """Thread-safe in-memory LRU + TTL cache for read-heavy public payloads."""

    def __init__(self, maxsize: int = 512, default_ttl: int = 30):
        self.maxsize = max(16, maxsize)
        self.default_ttl = max(1, default_ttl)
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, Any, str]] = OrderedDict()
        self.hits = 0
        self.misses = 0
        self.evictions = 0

    def _compute_etag(self, value: Any) -> str:
        try:
            encoded = json.dumps(value, sort_keys=True, default=str).encode("utf-8")
        except Exception:
            encoded = repr(value).encode("utf-8")
        digest = hashlib.sha256(encoded).hexdigest()[:16]
        return f'W/"{digest}"'

    def get(self, key: str) -> tuple[Any, Optional[str]]:
        if not getattr(settings, "RESPONSE_CACHE_ENABLED", True):
            return None, None

        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if not item:
                self.misses += 1
                return None, None
            expires_at, value, etag = item
            if expires_at <= now:
                self._store.pop(key, None)
                self.misses += 1
                return None, None
            self._store.move_to_end(key)
            self.hits += 1
            return value, etag

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> str:
        etag = self._compute_etag(value)
        if not getattr(settings, "RESPONSE_CACHE_ENABLED", True):
            return etag

        ttl = max(1, int(ttl_seconds or self.default_ttl))
        expires_at = time.monotonic() + ttl
        with self._lock:
            if key in self._store:
                self._store.move_to_end(key)
            else:
                while len(self._store) >= self.maxsize:
                    self._store.popitem(last=False)
                    self.evictions += 1
            self._store[key] = (expires_at, value, etag)
        return etag

    def delete_prefix(self, prefix: str) -> int:
        with self._lock:
            keys = [k for k in self._store.keys() if k.startswith(prefix)]
            for k in keys:
                self._store.pop(k, None)
            return len(keys)

    def sweep_expired(self) -> int:
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (exp, _, _) in self._store.items() if exp <= now]
            for k in expired:
                self._store.pop(k, None)
            return len(expired)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            self.hits = 0
            self.misses = 0
            self.evictions = 0

    def stats(self) -> dict[str, Any]:
        with self._lock:
            total = self.hits + self.misses
            hit_rate = round((self.hits / total) * 100.0, 2) if total > 0 else 0.0
            return {
                "enabled": bool(getattr(settings, "RESPONSE_CACHE_ENABLED", True)),
                "entries": len(self._store),
                "maxsize": self.maxsize,
                "default_ttl_seconds": self.default_ttl,
                "hits": self.hits,
                "misses": self.misses,
                "evictions": self.evictions,
                "hit_rate_percent": hit_rate,
            }


response_cache = TTLCache(
    maxsize=int(getattr(settings, "RESPONSE_CACHE_MAX_ITEMS", 512)),
    default_ttl=int(getattr(settings, "RESPONSE_CACHE_TTL_SECONDS", 30)),
)
