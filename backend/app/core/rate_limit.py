import time
from collections import defaultdict, deque
from threading import Lock


class SlidingWindowRateLimiter:
    """Lightweight in-memory sliding-window rate limiter (zero Redis overhead).

    Suitable for single-VPS deployments with 2 Uvicorn workers to throttle
    brute-force login attempts on `/api/v1/auth/login`.
    """

    def __init__(self, *, max_attempts: int, window_seconds: int) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_and_record(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_attempts:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)


# 10 login attempts per 5 minutes per IP/email key
login_rate_limiter = SlidingWindowRateLimiter(max_attempts=10, window_seconds=300)
