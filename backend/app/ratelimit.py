"""In-memory sliding-window rate limits per client IP (one backend process; use Redis if you scale out).

Client IP = first X-Forwarded-For address. That header is trusted because the backend is only
reachable through the Next.js apps / Nginx, which set it (see deploy/nginx.conf). If it's missing,
all clients share the "unknown" bucket, which errs on the side of limiting.
"""
import threading
import time
from collections import deque

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import Settings


class SlidingWindow:
    def __init__(self, limit: int, window_seconds: float):
        self.limit, self.window = limit, window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def hit(self, key: str) -> float | None:
        """Record a request; return seconds to wait if over the limit (the request is then not counted)."""
        now = time.monotonic()
        with self._lock:
            if now - self._last_sweep > self.window:  # drop idle clients so memory stays bounded
                self._hits = {k: q for k, q in self._hits.items() if q and now - q[-1] < self.window}
                self._last_sweep = now
            q = self._hits.setdefault(key, deque())
            while q and now - q[0] >= self.window:
                q.popleft()
            if len(q) >= self.limit:
                return self.window - (now - q[0])
            q.append(now)
            return None


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def build_rules(settings: Settings) -> dict[tuple[str, str], list[tuple[SlidingWindow, str]]]:
    return {
        ("POST", "/chat"): [
            (SlidingWindow(settings.rate_limit_chat_per_minute, 60), "Too many messages. Please wait a moment."),
            (SlidingWindow(settings.rate_limit_chat_per_day, 86_400), "Daily message limit reached."),
        ],
        ("POST", "/admin/login"): [
            (SlidingWindow(settings.rate_limit_login_per_15min, 900), "Too many sign-in attempts. Try again later."),
        ],
    }


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, settings: Settings):
        super().__init__(app)
        self.settings = settings
        self.reset()
        RateLimitMiddleware.instances.append(self)

    instances: list["RateLimitMiddleware"] = []  # so tests can reset the counters

    def reset(self) -> None:
        self.rules = build_rules(self.settings)

    async def dispatch(self, request: Request, call_next):
        rules = self.rules.get((request.method, request.url.path))
        if rules:
            ip = client_ip(request)
            for window, message in rules:
                wait = window.hit(ip)
                if wait is not None:
                    return JSONResponse({"detail": message}, status_code=429,
                                        headers={"Retry-After": str(max(1, round(wait)))})
        return await call_next(request)
