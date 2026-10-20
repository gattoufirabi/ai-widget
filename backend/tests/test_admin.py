"""Admin API: auth, documents, settings, conversation log. Uses fakes (no Ollama)."""
import time

import pytest
from fastapi.testclient import TestClient

from app.assistant_settings import SettingsStore
from app.auth import COOKIE_NAME, create_token, hash_password, verify_password, verify_token
from app.config import get_settings
from app.conversation_log import ConversationLog
from app.main import app, get_conversation_log, get_llm, get_provider_keys, get_settings_store, get_store
from app.provider_keys import ProviderKeys
from tests.conftest import FakeLLM, make_pdf

PASSWORD = "correct horse battery"


@pytest.fixture
def admin(settings, store, tmp_path):
    settings = settings.model_copy(update={"admin_password_hash": hash_password(PASSWORD, iterations=1000),
                                           "secret_key": "test-secret-key-0123456789"})
    llm = FakeLLM()
    log = ConversationLog(tmp_path / "log.sqlite3")
    app.dependency_overrides = {
        get_settings: lambda: settings, get_store: lambda: store, get_llm: lambda: llm,
        get_settings_store: lambda: SettingsStore(tmp_path / "settings.json"),
        get_conversation_log: lambda: log,
        get_provider_keys: lambda: ProviderKeys(tmp_path / "keys.json", settings),
    }
    yield TestClient(app), settings, log
    app.dependency_overrides = {}


def login(http) -> None:
    assert http.post("/admin/login", json={"username": "admin", "password": PASSWORD}).status_code == 200


def test_password_hash_and_token_roundtrip():
    encoded = hash_password("s3cret-password", iterations=1000)
    assert "$" not in encoded  # Docker Compose would expand "$" in env files
    assert verify_password("s3cret-password", encoded) and not verify_password("wrong", encoded)
    assert verify_password("s3cret-password", encoded.replace(":", "$"))  # legacy format still accepted
    token = create_token("admin", "k", ttl_seconds=60)
    assert verify_token(token, "k") == "admin"
    assert verify_token(token, "other-key") is None
    assert verify_token(token[:-2] + "xx", "k") is None
    assert verify_token(create_token("admin", "k", ttl_seconds=-1), "k") is None


def test_admin_routes_require_login(admin):
    http, _, _ = admin
    for method, path in [("get", "/admin/me"), ("get", "/admin/documents"), ("get", "/admin/stats"),
                         ("put", "/admin/settings"), ("post", "/admin/site/crawl"), ("get", "/admin/conversations")]:
        assert getattr(http, method)(path).status_code == 401, path
    assert http.post("/admin/login", json={"username": "admin", "password": "nope"}).status_code == 401
    login(http)
    assert http.get("/admin/me").json() == {"username": "admin"}
    cookie = http.cookies.get(COOKIE_NAME)
    assert cookie and "admin" not in cookie.split(".")[1]  # signed, not a plain username
    http.post("/admin/logout")
    assert http.get("/admin/me").status_code == 401


def test_admin_disabled_until_secret_and_password_are_set(admin):
    http, settings, _ = admin
    app.dependency_overrides[get_settings] = lambda: settings.model_copy(update={"secret_key": "change-me"})
    assert http.post("/admin/login", json={"username": "admin", "password": PASSWORD}).status_code == 503


def test_upload_list_preview_delete_document(admin):
    http, settings, _ = admin
    login(http)
    pdf = make_pdf(settings.pdf_path.parent / "src" / "guide.pdf", ["Opening hours: 8:30 to 17:30.", "Prices."])

    resp = http.post("/admin/documents", files={"file": ("../../evil name!.pdf", pdf.read_bytes(), "application/pdf")})
    assert resp.status_code == 200 and resp.json()["status"] == "added"
    stored_name = resp.json()["filename"]
    assert stored_name == "evil name.pdf" and (settings.pdf_path / stored_name).exists()  # no path traversal

    docs = http.get("/admin/documents").json()
    assert docs == [{**docs[0], "filename": stored_name, "chunks": 2, "pages_with_text": 2, "indexed": True}]

    text = http.get(f"/admin/documents/{stored_name}/text").json()
    assert [p["page"] for p in text["pages"]] == [1, 2] and "8:30" in text["pages"][0]["chunks"][0]

    assert http.delete(f"/admin/documents/{stored_name}").json()["deleted_file"] is True
    assert http.get("/admin/documents").json() == []


def test_upload_rejects_non_pdf_and_traversal(admin):
    http, _, _ = admin
    login(http)
    assert http.post("/admin/documents", files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 400
    assert http.post("/admin/documents", files={"file": ("a.pdf", b"not a pdf", "application/pdf")}).status_code == 400
    assert http.delete("/admin/documents/..%2F..%2F.env").status_code in (400, 404)


def test_settings_roundtrip_and_validation(admin):
    http, _, _ = admin
    login(http)
    current = http.get("/admin/settings").json()
    current.update(assistant_name="Maxi", color="#123abc", extra_instructions="Be brief.")
    assert http.put("/admin/settings", json=current).status_code == 200
    assert http.get("/config").json()["assistant_name"] == "Maxi"
    assert http.put("/admin/settings", json={**current, "color": "red"}).status_code == 422


def test_chat_is_logged_and_unanswered_questions_are_found(admin):
    http, settings, log = admin
    login(http)
    make_pdf(settings.pdf_path / "hours.pdf", ["Opening hours: we are open Monday to Friday from 8:30 to 17:30."])
    http.post("/admin/documents/reindex")

    http.post("/chat", json={"message": "What are your opening hours?", "session_id": "abc",
                             "page_url": "https://site.test/contact?token=secret#x"})
    app.dependency_overrides[get_llm]().reply = "I don't have this information."
    http.post("/chat", json={"message": "Who is the CEO?", "session_id": "abc"})

    items = http.get("/admin/conversations").json()["items"]
    assert [i["question"] for i in items] == ["Who is the CEO?", "What are your opening hours?"]
    assert items[1]["grounded"] is True and items[1]["page_url"] == "https://site.test/contact#x"  # query dropped
    unanswered = http.get("/admin/conversations", params={"unanswered": True}).json()
    assert unanswered["total"] == 1 and unanswered["items"][0]["question"] == "Who is the CEO?"

    stats = http.get("/admin/stats").json()
    assert stats["totals"]["questions"] == 2 and stats["totals"]["answer_rate"] == 0.5
    assert stats["recent_unanswered"][0]["question"] == "Who is the CEO?"
    assert stats["index"]["documents"] == 1

    # which model answered and its token usage (FakeLLM reports 100 prompt + 10 completion tokens)
    assert all(i["model"].startswith("local:") for i in items)
    assert (items[0]["prompt_tokens"], items[0]["completion_tokens"]) == (100, 10)
    assert stats["per_model"] == [{"model": items[0]["model"], "questions": 2,
                                   "prompt_tokens": 200, "completion_tokens": 20}]


def test_log_migrates_old_database_and_sums_usage_per_model(tmp_path):
    import sqlite3
    path = tmp_path / "old.sqlite3"
    db = sqlite3.connect(path)  # schema before model/token columns existed
    db.executescript("""CREATE TABLE conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
        session_id TEXT, page_url TEXT, lang TEXT, question TEXT NOT NULL, answer TEXT NOT NULL,
        sources_json TEXT NOT NULL, cited_json TEXT NOT NULL, grounded INTEGER NOT NULL, status TEXT NOT NULL,
        latency_ms INTEGER, first_token_ms INTEGER);""")
    from datetime import datetime, timezone
    db.execute("INSERT INTO conversations (created_at, question, answer, sources_json, cited_json, grounded, status) "
               "VALUES (?, 'old question', '', '[]', '[]', 1, 'ok')",
               (datetime.now(timezone.utc).isoformat(timespec="seconds"),))
    db.commit()
    db.close()

    log = ConversationLog(path)
    log.add({"question": "q1", "model": "anthropic:claude-haiku-5-5", "prompt_tokens": 3000, "completion_tokens": 200})
    log.add({"question": "q2", "model": "anthropic:claude-haiku-5-5", "prompt_tokens": 2000, "completion_tokens": 100})
    log.add({"question": "q3", "model": "local:qwen3:8b", "status": "error"})  # no usage reported
    items, _ = log.search()
    assert items[-1]["question"] == "old question" and items[-1]["model"] is None and items[-1]["prompt_tokens"] is None
    assert {r["model"]: (r["questions"], r["prompt_tokens"], r["completion_tokens"]) for r in log.stats()["per_model"]} == {
        "anthropic:claude-haiku-5-5": (2, 5000, 300), "local:qwen3:8b": (1, 0, 0), None: (1, 0, 0)}
    ConversationLog(path)  # reopening an already migrated database is a no-op


def test_log_stats_token_totals_and_per_session_average(tmp_path):
    log = ConversationLog(tmp_path / "l.sqlite3")
    log.add({"question": "a1", "session_id": "a", "prompt_tokens": 3000, "completion_tokens": 200})
    log.add({"question": "a2", "session_id": "a", "prompt_tokens": 1000, "completion_tokens": 100})
    log.add({"question": "b1", "session_id": "b", "prompt_tokens": 2000, "completion_tokens": 100})
    log.add({"question": "c1", "session_id": "c", "status": "error"})  # no usage: not in the average
    log.add({"question": "old", "session_id": "d", "prompt_tokens": 9000, "completion_tokens": 900,
             "created_at": "2000-01-01T00:00:00+00:00"})  # outside the period
    t = log.stats(days=30)["totals"]
    assert (t["prompt_tokens"], t["completion_tokens"]) == (6000, 400)
    assert (t["avg_prompt_tokens_per_session"], t["avg_completion_tokens_per_session"]) == (3000, 200)
    assert [(d["prompt_tokens"], d["completion_tokens"]) for d in log.stats(days=30)["per_day"]] == [(6000, 400)]
    empty = ConversationLog(tmp_path / "empty.sqlite3").stats()["totals"]
    assert empty["prompt_tokens"] == 0 and empty["avg_prompt_tokens_per_session"] is None


def test_api_token_gives_server_to_server_admin_access(admin):
    from pydantic import SecretStr
    http, settings, _ = admin
    token = "t" * 40
    app.dependency_overrides[get_settings] = lambda: settings.model_copy(update={"admin_api_token": SecretStr(token)})
    assert http.get("/admin/stats", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    assert http.get("/admin/stats", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert http.get("/admin/stats").status_code == 401  # no cookie, no token
    # A short token never enables token access (weak secrets are refused)
    app.dependency_overrides[get_settings] = lambda: settings.model_copy(update={"admin_api_token": SecretStr("short")})
    assert http.get("/admin/stats", headers={"Authorization": "Bearer short"}).status_code == 401


def test_log_purge_removes_old_rows(tmp_path):
    log = ConversationLog(tmp_path / "l.sqlite3")
    log.add({"question": "old", "created_at": "2000-01-01T00:00:00+00:00"})
    log.add({"question": "new"})
    assert log.purge(older_than_days=30) == 1
    assert [i["question"] for i in log.search()[0]] == ["new"]


def test_password_check_is_slow_enough():
    encoded = hash_password("x" * 12)  # production iteration count
    started = time.perf_counter()
    verify_password("y" * 12, encoded)
    assert time.perf_counter() - started > 0.05  # brute force must be expensive
