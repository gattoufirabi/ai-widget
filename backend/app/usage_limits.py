"""Token limits set in the admin panel (Settings > Usage limits): per visitor per day, and for the whole
platform per day and per month. They cap API bills and stop one visitor from using the whole budget.

- Platform usage is summed from the conversation log (it survives restarts).
- Visitor usage is kept in memory per client IP, like the rate limits (app/ratelimit.py): IP addresses are
  never written to disk, so the count starts again when the backend restarts.

A limit is checked before each answer; the answer that crosses it is still finished, the next one is refused.
Days and months are UTC.
"""
import threading
from dataclasses import dataclass
from datetime import datetime, timezone

from app.conversation_log import ConversationLog


@dataclass
class LimitHit:
    scope: str  # "visitor_day" | "platform_day" | "platform_month"
    used: int
    limit: int


def day_start(now: datetime) -> datetime:
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def month_start(now: datetime) -> datetime:
    return day_start(now).replace(day=1)


class VisitorUsage:
    """Tokens used today per client IP, in memory only."""

    def __init__(self):
        self._day = ""
        self._tokens: dict[str, int] = {}
        self._lock = threading.Lock()

    def _roll(self, now: datetime) -> None:
        today = now.strftime("%Y-%m-%d")
        if today != self._day:  # a new day: everyone starts again (also keeps memory bounded)
            self._day, self._tokens = today, {}

    def used(self, ip: str, now: datetime | None = None) -> int:
        with self._lock:
            self._roll(now or datetime.now(timezone.utc))
            return self._tokens.get(ip, 0)

    def add(self, ip: str, tokens: int, now: datetime | None = None) -> None:
        if tokens <= 0:
            return
        with self._lock:
            self._roll(now or datetime.now(timezone.utc))
            self._tokens[ip] = self._tokens.get(ip, 0) + tokens

    def reset(self) -> None:
        with self._lock:
            self._day, self._tokens = "", {}


def platform_usage(log: ConversationLog, now: datetime | None = None) -> dict[str, int]:
    now = now or datetime.now(timezone.utc)
    return {"day": log.tokens_since(day_start(now)), "month": log.tokens_since(month_start(now))}


def check_limits(limits, log: ConversationLog, visitors: VisitorUsage, ip: str,
                 now: datetime | None = None) -> LimitHit | None:
    """The first limit already reached, or None. `limits` is AssistantSettings.usage_limits (0 = no limit)."""
    now = now or datetime.now(timezone.utc)
    if limits.visitor_daily_tokens:
        used = visitors.used(ip, now)
        if used >= limits.visitor_daily_tokens:
            return LimitHit("visitor_day", used, limits.visitor_daily_tokens)
    if limits.platform_daily_tokens:
        used = log.tokens_since(day_start(now))
        if used >= limits.platform_daily_tokens:
            return LimitHit("platform_day", used, limits.platform_daily_tokens)
    if limits.platform_monthly_tokens:
        used = log.tokens_since(month_start(now))
        if used >= limits.platform_monthly_tokens:
            return LimitHit("platform_month", used, limits.platform_monthly_tokens)
    return None
