import time
import threading
from typing import Any, Optional, Dict, Tuple


class TTLCache:
    """Thread-safe in-memory TTL cache for fast read endpoints."""

    def __init__(self, default_ttl: float = 120.0):
        self._store: Dict[str, Tuple[float, Any]] = {}
        self._lock = threading.RLock()
        self.default_ttl = default_ttl

    def get(self, key: str) -> Optional[Any]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            expires_at, value = entry
            if now > expires_at:
                self._store.pop(key, None)
                return None
            return value

    def set(self, key: str, value: Any, ttl: Optional[float] = None) -> None:
        ttl_val = self.default_ttl if ttl is None else ttl
        expires_at = time.monotonic() + ttl_val
        with self._lock:
            self._store[key] = (expires_at, value)

    def invalidate(self, prefix: Optional[str] = None) -> None:
        with self._lock:
            if prefix is None:
                self._store.clear()
            else:
                keys = [k for k in self._store if k.startswith(prefix)]
                for k in keys:
                    self._store.pop(k, None)


consolidated_cache = TTLCache(default_ttl=180.0)
entity_cache = TTLCache(default_ttl=120.0)
user_cache = TTLCache(default_ttl=300.0)
