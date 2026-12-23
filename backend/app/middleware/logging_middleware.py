"""Request logging, timing headers, security headers, and per-IP sliding-window rate limiting."""

import math
import time
import uuid
from collections import defaultdict, deque
from threading import Lock
from typing import Deque

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse


class _SlidingWindowLimiter:
    def __init__(self, max_requests: int, window_seconds: int):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()
        self._last_cleanup = time.monotonic()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            # Periodically evict stale keys to keep memory bounded
            if now - self._last_cleanup > self.window_seconds:
                stale_keys = [
                    k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff
                ]
                for k in stale_keys:
                    del self._buckets[k]
                self._last_cleanup = now

            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                retry_after = max(1, math.ceil(self.window_seconds - (now - bucket[0])))
                return False, retry_after

            bucket.append(now)
            return True, 0


_general_limiter = _SlidingWindowLimiter(max_requests=120, window_seconds=900)
_upload_limiter = _SlidingWindowLimiter(max_requests=15, window_seconds=900)
_ai_limiter = _SlidingWindowLimiter(max_requests=40, window_seconds=900)

_AI_PATHS = ("/api/chat", "/api/translate", "/api/compare")


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip() or "unknown"
    return request.client.host if request.client else "unknown"


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        req_id = str(uuid.uuid4())[:12]
        start = time.perf_counter()

        path = request.url.path
        if path.startswith("/api") and request.method != "OPTIONS":
            ip = _client_ip(request)
            checks = [(_general_limiter, "Too many requests. Please wait before trying again.")]
            if path == "/api/documents/upload" and request.method == "POST":
                checks.append((_upload_limiter, "Upload rate limit exceeded. Please try again later."))
            elif any(path.startswith(p) for p in _AI_PATHS) and request.method == "POST":
                checks.append((_ai_limiter, "AI request rate limit exceeded. Please try again later."))

            for limiter, message in checks:
                allowed, retry_after = limiter.check(ip)
                if not allowed:
                    return JSONResponse(
                        status_code=429,
                        content={"detail": message, "retry_after_seconds": retry_after},
                        headers={
                            "Retry-After": str(retry_after),
                            "X-Request-ID": req_id,
                            "X-Content-Type-Options": "nosniff",
                            "Referrer-Policy": "strict-origin-when-cross-origin",
                        },
                    )

        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response
