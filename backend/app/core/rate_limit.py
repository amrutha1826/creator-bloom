"""In-memory per-user sliding-window rate limiter for AI Studio endpoints."""

from collections import deque
from threading import Lock
import time
from typing import Callable, Deque, Dict


class RateLimitExceededError(Exception):
    """Raised when a user exceeds the allowed request rate."""

    def __init__(self, retry_after_seconds: int) -> None:
        self.retry_after_seconds = max(1, retry_after_seconds)
        super().__init__(
            f"Rate limit exceeded. Please wait {self.retry_after_seconds} seconds before retrying."
        )


class SlidingWindowRateLimiter:
    """Thread-safe per-key sliding-window rate limiter."""

    def __init__(
        self,
        *,
        max_requests: int,
        window_seconds: float = 60.0,
        clock: Callable[[], float] | None = None,
    ) -> None:
        if max_requests < 1:
            raise ValueError("max_requests must be at least 1.")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be positive.")

        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._clock = clock or time.monotonic
        self._buckets: Dict[str, Deque[float]] = {}
        self._lock = Lock()

    def check_and_consume(self, key: str) -> None:
        """Record a request for `key` or raise RateLimitExceededError if over quota."""
        now = self._clock()
        cutoff = now - self._window_seconds

        with self._lock:
            timestamps = self._buckets.setdefault(key, deque())
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= self._max_requests:
                oldest = timestamps[0]
                retry_after = int(max(1, (oldest + self._window_seconds) - now + 0.999))
                raise RateLimitExceededError(retry_after_seconds=retry_after)

            timestamps.append(now)

    def reset(self, key: str | None = None) -> None:
        """Clear recorded request history for a key or all keys."""
        with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)
