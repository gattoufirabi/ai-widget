"""Anonymous conversation log (SQLite) for the admin panel: what visitors ask, what went unanswered.

Privacy: no IP address or visitor identity is stored. `session_id` is a random id generated per
browser tab by the widget, and page URLs are stored without their query string. Rows older than
LOG_RETENTION_DAYS are purged.
"""
import json
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

SCHEMA = """
CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    session_id TEXT,
    page_url TEXT,
    lang TEXT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    cited_json TEXT NOT NULL,
    grounded INTEGER NOT NULL,
    status TEXT NOT NULL,            -- ok | error | aborted | limited (a token limit was reached)
    latency_ms INTEGER,
    first_token_ms INTEGER,
    model TEXT,                      -- chat model label, e.g. "local:qwen3:8b", "anthropic:claude-haiku-5-5"
    prompt_tokens INTEGER,
    completion_tokens INTEGER
);
CREATE INDEX IF NOT EXISTS idx_conversations_created ON conversations(created_at);
"""
# Columns added after the first release: older databases get them in place (old rows stay NULL).
ADDED_COLUMNS = {"model": "TEXT", "prompt_tokens": "INTEGER", "completion_tokens": "INTEGER"}


def strip_query(url: str | None) -> str | None:
    if not url:
        return None
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "", parts.fragment))[:500]


class ConversationLog:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._db.executescript(SCHEMA)
            existing = {r["name"] for r in self._db.execute("PRAGMA table_info(conversations)")}
            for name, sql_type in ADDED_COLUMNS.items():
                if name not in existing:
                    self._db.execute(f"ALTER TABLE conversations ADD COLUMN {name} {sql_type}")
            self._db.commit()

    def add(self, record: dict) -> None:
        with self._lock, self._db:
            self._db.execute(
                """INSERT INTO conversations (created_at, session_id, page_url, lang, question, answer,
                   sources_json, cited_json, grounded, status, latency_ms, first_token_ms,
                   model, prompt_tokens, completion_tokens)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    record.get("created_at") or datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    (record.get("session_id") or "")[:64] or None,
                    strip_query(record.get("page_url")),
                    (record.get("lang") or "")[:10] or None,
                    record["question"],
                    record.get("answer", ""),
                    json.dumps(record.get("sources", []), ensure_ascii=False),
                    json.dumps(record.get("cited", [])),
                    int(bool(record.get("grounded"))),
                    record.get("status", "ok"),
                    record.get("latency_ms"),
                    record.get("first_token_ms"),
                    (record.get("model") or "")[:200] or None,
                    record.get("prompt_tokens"),
                    record.get("completion_tokens"),
                ),
            )

    def search(self, q: str = "", unanswered: bool = False, limit: int = 50, offset: int = 0) -> tuple[list[dict], int]:
        where, args = [], []
        if q:
            where.append("(question LIKE ? OR answer LIKE ?)")
            args += [f"%{q}%", f"%{q}%"]
        if unanswered:
            where.append(UNANSWERED)
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        with self._lock:
            total = self._db.execute(f"SELECT COUNT(*) FROM conversations {clause}", args).fetchone()[0]
            rows = self._db.execute(
                f"SELECT * FROM conversations {clause} ORDER BY id DESC LIMIT ? OFFSET ?", [*args, limit, offset]
            ).fetchall()
        return [_row(r) for r in rows], total

    def stats(self, days: int = 30) -> dict:
        since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")
        with self._lock:
            per_day = self._db.execute(
                f"""SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS questions,
                       SUM(grounded) AS answered, SUM(status = 'error') AS errors,
                       SUM({UNANSWERED}) AS unanswered, COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens
                    FROM conversations WHERE created_at >= ? GROUP BY day ORDER BY day""",
                (since,),
            ).fetchall()
            totals = self._db.execute(
                f"""SELECT COUNT(*) AS questions, COALESCE(SUM(grounded), 0) AS answered,
                       COALESCE(SUM(status = 'error'), 0) AS errors, COALESCE(SUM({UNANSWERED}), 0) AS unanswered,
                       AVG(latency_ms) AS avg_latency_ms, AVG(first_token_ms) AS avg_first_token_ms,
                       COUNT(DISTINCT session_id) AS sessions, COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens
                    FROM conversations WHERE created_at >= ?""",
                (since,),
            ).fetchone()
            # Per conversation (widget session): only those whose model reported its token usage.
            per_session = self._db.execute(
                """SELECT AVG(p) AS avg_prompt, AVG(c) AS avg_completion FROM (
                       SELECT SUM(prompt_tokens) AS p, COALESCE(SUM(completion_tokens), 0) AS c FROM conversations
                       WHERE created_at >= ? AND session_id IS NOT NULL AND prompt_tokens IS NOT NULL
                       GROUP BY session_id)""",
                (since,),
            ).fetchone()
            per_model = self._db.execute(
                """SELECT model, COUNT(*) AS questions, COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens
                    FROM conversations WHERE created_at >= ? AND status != 'limited'  -- no model answered those
                    GROUP BY model ORDER BY questions DESC""",
                (since,),
            ).fetchall()
            recent_unanswered = self._db.execute(
                f"SELECT question, created_at FROM conversations WHERE {UNANSWERED} ORDER BY id DESC LIMIT 10"
            ).fetchall()
        t = dict(totals)
        return {
            "days": days,
            "totals": {
                **t,
                "answer_rate": round(t["answered"] / t["questions"], 3) if t["questions"] else None,
                "avg_latency_ms": round(t["avg_latency_ms"]) if t["avg_latency_ms"] is not None else None,
                "avg_first_token_ms": round(t["avg_first_token_ms"]) if t["avg_first_token_ms"] is not None else None,
                "avg_prompt_tokens_per_session": _round(per_session["avg_prompt"]),
                "avg_completion_tokens_per_session": _round(per_session["avg_completion"]),
            },
            "per_day": [dict(r) for r in per_day],
            # model is null for rows logged before models were recorded
            "per_model": [dict(r) for r in per_model],
            "recent_unanswered": [dict(r) for r in recent_unanswered],
        }

    def tokens_since(self, since: datetime) -> int:
        """Input + output tokens of the answers logged since `since` (for the usage limits)."""
        with self._lock:
            row = self._db.execute(
                "SELECT COALESCE(SUM(prompt_tokens), 0) + COALESCE(SUM(completion_tokens), 0) FROM conversations "
                "WHERE created_at >= ?", (since.astimezone(timezone.utc).isoformat(timespec="seconds"),)).fetchone()
        return int(row[0])

    def purge(self, older_than_days: int) -> int:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=older_than_days)).isoformat(timespec="seconds")
        with self._lock, self._db:
            return self._db.execute("DELETE FROM conversations WHERE created_at < ?", (cutoff,)).rowcount


# "Unanswered": the assistant finished but cited nothing (no source covered the question), or failed.
# Aborted answers (visitor left) are not counted.
UNANSWERED = "(status = 'error' OR (status = 'ok' AND grounded = 0))"


def _round(v: float | None) -> int | None:
    return round(v) if v is not None else None


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["sources"] = json.loads(d.pop("sources_json"))
    d["cited"] = json.loads(d.pop("cited_json"))
    d["grounded"] = bool(d["grounded"])
    return d
