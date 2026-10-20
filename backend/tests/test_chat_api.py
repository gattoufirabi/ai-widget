import json
import re

import pytest
from fastapi.testclient import TestClient

from app.chat import retrieval_query
from app.config import get_settings
from app.assistant_settings import SettingsStore
from app.conversation_log import ConversationLog
from app.main import app, get_conversation_log, get_llm, get_provider_keys, get_settings_store, get_store
from app.provider_keys import ProviderKeys
from app.rag.ingest_pdf import sync_folder
from tests.conftest import FakeLLM, make_pdf


def parse_sse(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


@pytest.fixture
def client(settings, store):
    make_pdf(settings.pdf_path / "hours.pdf", ["Opening hours: we are open Monday to Friday from 8:30 to 17:30."],
             title="Opening hours")
    sync_folder(settings.pdf_path, store, FakeLLM(), settings)

    llm = FakeLLM()
    log = ConversationLog(settings.chroma_path.parent / "log.sqlite3")  # never the real data/ log
    app.dependency_overrides = {get_settings: lambda: settings, get_store: lambda: store, get_llm: lambda: llm,
                                get_conversation_log: lambda: log,
                                get_settings_store: lambda: SettingsStore(settings.chroma_path.parent / "s.json"),
                                get_provider_keys: lambda: ProviderKeys(settings.chroma_path.parent / "k.json", settings)}
    yield TestClient(app), llm
    app.dependency_overrides = {}


def test_chat_streams_sources_tokens_then_done(client):
    http, llm = client
    resp = http.post("/chat", json={"message": "What are your opening hours?", "page_url": "https://x.test/contact"})
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")

    events = parse_sse(resp.text)
    names = [e for e, _ in events]
    assert names[0] == "sources" and names[-2:] == ["links", "done"] and set(names[1:-2]) == {"token"}

    sources = events[0][1]["sources"]
    assert sources[0] == {**sources[0], "kind": "document", "filename": "hours.pdf", "page": 1, "id": 1}
    assert "".join(d["text"] for e, d in events if e == "token").strip() == llm.reply
    assert events[-2][1] == {"links": []}  # a document citation is not a link
    assert events[-1][1]["cited"] == [1] and events[-1][1]["grounded"] is True

    system = llm.last_messages[0]["content"]
    assert "[1] Document: Hours (file: hours.pdf, page 1)" in system
    assert "https://x.test/contact" in system


def test_citation_numbers_without_matching_source_are_ignored(client):
    http, llm = client
    llm.reply = "Something [7]."
    done = parse_sse(http.post("/chat", json={"message": "opening hours"}).text)[-1][1]
    assert done["cited"] == [] and done["grounded"] is False


def test_irrelevant_question_gets_no_context(client, settings):
    http, llm = client
    events = parse_sse(http.post("/chat", json={"message": "zebra quantum banana"}).text)
    assert events[0] == ("sources", {"sources": []})
    assert "CONTEXT: none." in llm.last_messages[0]["content"]


def test_history_is_trimmed_to_max_turns(client, settings):
    http, llm = client
    history = [{"role": r, "content": f"m{i}"} for i in range(20) for r in ("user", "assistant")]
    http.post("/chat", json={"message": "opening hours", "history": history})
    # system + kept history + current question
    assert len(llm.last_messages) == 1 + 2 * settings.max_history_turns + 1


def test_model_failure_becomes_error_event_without_internals(client):
    http, llm = client
    llm.fail = True
    events = parse_sse(http.post("/chat", json={"message": "opening hours"}).text)
    assert events[-1][0] == "error"
    assert "crashed" not in events[-1][1]["message"]


@pytest.mark.parametrize("payload", [{"message": ""}, {"message": "   "}, {}, {"message": "hi", "history": [{"role": "system", "content": "x"}]}])
def test_invalid_requests_are_rejected(client, payload):
    http, _ = client
    assert http.post("/chat", json=payload).status_code == 422


def test_cited_website_pages_become_links_and_uncited_ones_do_not(client, settings, store):
    from tests.test_crawl import SITE, fake_site
    from app.rag.crawl_site import index_site
    index_site("http://site.test", store, FakeLLM(), settings, fake_site(SITE))
    http, llm = client

    events = parse_sse(http.post("/chat", json={"message": "How much is the Pro support plan per month?"}).text)
    sources = events[0][1]["sources"]
    pricing = next(s for s in sources if s["kind"] == "page" and s["url"].endswith("#pricing"))
    assert pricing["section"] == "Support plans"

    llm.reply = f"The Pro plan costs 149 EUR per month, see our pricing [{pricing['id']}]."
    events = parse_sse(http.post("/chat", json={"message": "How much is the Pro support plan per month?"}).text)
    links = dict(events)["links"]["links"]
    assert links == [{"source_id": pricing["id"], "title": "Support plans", "page_title": "Home",
                      "url": "http://site.test/#pricing"}]

    llm.reply = "The Pro plan costs 149 EUR per month."  # no citation → no link
    assert dict(parse_sse(http.post("/chat", json={"message": "Pro support plan price"}).text))["links"] == {"links": []}
    system = llm.last_messages[0]["content"]
    assert re.search(r"Website page \(content as of \d{4}-\d{2}-\d{2}\): Home > Support plans", system)


def test_public_config_and_extra_instructions(client, tmp_path):
    from app.assistant_settings import AssistantSettings
    http, llm = client
    store = SettingsStore(tmp_path / "s.json")
    store.save(AssistantSettings(assistant_name="Bot", extra_instructions="Always say merci."))
    app.dependency_overrides[get_settings_store] = lambda: store

    cfg = http.get("/config").json()
    assert cfg["assistant_name"] == "Bot" and "extra_instructions" not in cfg  # never public

    http.post("/chat", json={"message": "opening hours"})
    assert "Always say merci." in llm.last_messages[0]["content"]


def test_short_follow_up_includes_previous_question():
    history = [{"role": "user", "content": "Tell me about the Pro plan"}, {"role": "assistant", "content": "..."}]
    assert retrieval_query("and the price?", history) == "Tell me about the Pro plan\nand the price?"
    long_q = "What are the payment terms for invoices and the penalties for late payment please?"
    assert retrieval_query(long_q, history) == long_q


def set_limits(settings, **limits):
    store = SettingsStore(settings.chroma_path.parent / "s.json")
    current = store.load()
    store.save(current.model_copy(update={"usage_limits": current.usage_limits.model_copy(update=limits)}))


def test_visitor_token_limit_stops_the_next_answer(client, settings):
    http, llm = client
    set_limits(settings, visitor_daily_tokens=150)  # each fake answer uses 100 + 10 tokens
    ip = {"X-Forwarded-For": "203.0.113.7"}
    first = parse_sse(http.post("/chat", json={"message": "opening hours"}, headers=ip).text)
    second = parse_sse(http.post("/chat", json={"message": "opening hours?"}, headers=ip).text)
    assert "limited" not in first[-1][1] and "limited" not in second[-1][1]  # 110 < 150 before the second
    llm.last_messages = []
    third = parse_sse(http.post("/chat", json={"message": "Quels sont vos horaires ?"}, headers=ip).text)
    assert third[-1][1]["limited"] == "visitor_day" and llm.last_messages == []  # no model call
    text = "".join(d["text"] for e, d in third if e == "token")
    assert text.startswith("L'assistant a atteint sa limite")  # in the question's language
    # Another visitor still gets answers
    other = parse_sse(http.post("/chat", json={"message": "opening hours"}, headers={"X-Forwarded-For": "198.51.100.2"}).text)
    assert "limited" not in other[-1][1]


def test_platform_limits_count_every_visitor_and_are_logged(client, settings):
    http, _ = client
    set_limits(settings, platform_daily_tokens=200)
    for ip in ["192.0.2.1", "192.0.2.2"]:
        http.post("/chat", json={"message": "opening hours"}, headers={"X-Forwarded-For": ip})
    blocked = parse_sse(http.post("/chat", json={"message": "opening hours"},
                                  headers={"X-Forwarded-For": "192.0.2.3"}).text)
    assert blocked[-1][1]["limited"] == "platform_day"
    log = app.dependency_overrides[get_conversation_log]()
    items, _ = log.search()
    assert items[0]["status"] == "limited" and items[0]["prompt_tokens"] is None
    stats = log.stats()
    assert stats["totals"]["questions"] == 3 and stats["totals"]["unanswered"] == 0  # a refusal isn't a gap
    set_limits(settings, platform_daily_tokens=0, platform_monthly_tokens=220)
    assert parse_sse(http.post("/chat", json={"message": "x"}).text)[-1][1]["limited"] == "platform_month"
