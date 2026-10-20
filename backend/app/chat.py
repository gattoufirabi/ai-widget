"""Chat pipeline: retrieve → prompt → stream. Emits the SSE events documented in backend/API.md."""
import json
import logging
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.config import Settings
from app.lang import detect_lang
from app.chat_models import ChatModel
from app.llm import ChatStats, OllamaClient
from app.rag.prompts import PromptProfile, build_messages
from app.rag.retriever import Source, retrieve
from app.rag.store import VectorStore

log = logging.getLogger(__name__)

_CITATION = re.compile(r"\[(\d+)\]")
# Follow-ups shorter than this ("and the price?") are searched together with the previous question.
SHORT_FOLLOW_UP_CHARS = 60


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=8000)


class ChatRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    history: list[HistoryMessage] = Field(default_factory=list, max_length=50)
    page_url: str | None = Field(default=None, max_length=2000)
    lang: str | None = Field(default=None, max_length=10)  # UI language hint; the model follows the message language
    session_id: str | None = Field(default=None, max_length=64)  # random per browser tab, for the anonymous log


def retrieval_query(question: str, history: list[dict]) -> str:
    previous = next((m["content"] for m in reversed(history) if m["role"] == "user"), None)
    if previous and len(question) < SHORT_FOLLOW_UP_CHARS:
        return f"{previous[:500]}\n{question}"
    return question


_LANG_PREFIX = re.compile(r"/(en|fr|ar)(?=/)")


def cited_links(sources: list[Source], cited: list[int], limit: int, lang: str | None = None) -> list[dict]:
    """Link buttons: only website pages the answer cited, so every URL is a real, indexed page.
    The same page in two languages ("/#/about" and "/en/#/about") gives one button, in the visitor's language."""
    chosen: dict[str, Source] = {}
    for s in sources:
        if s.id not in cited or s.kind != "page":
            continue
        key = _LANG_PREFIX.sub("", s.url, count=1)
        current = chosen.get(key)
        if current is None or (lang and detect_lang(s.text) == lang and detect_lang(current.text) != lang):
            chosen[key] = s
    return [{"source_id": s.id, "title": s.section or s.title, "page_title": s.title, "url": s.url}
            for s in chosen.values()][:limit]


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def limited_reply(req: ChatRequest, messages: dict[str, str], scope: str, settings: Settings,
                        on_complete: Callable[[dict], Awaitable[None]] | None = None) -> AsyncIterator[str]:
    """A token limit is reached (app/usage_limits.py): answer with the admin's message, without calling any
    model. Same events as a normal answer, so the widget needs nothing special; `done` says `limited`."""
    question = req.message[: settings.max_message_chars]
    lang = detect_lang(question) or (req.lang or "")[:2].lower() or "en"
    text = messages.get(lang) or messages.get("en", "")
    yield sse("sources", {"sources": []})
    yield sse("token", {"text": text})
    yield sse("links", {"links": []})
    yield sse("done", {"grounded": False, "cited": [], "limited": scope,
                       "usage": {"prompt_tokens": 0, "completion_tokens": 0}, "first_token_ms": 0, "latency_ms": 0})
    if on_complete is not None:
        try:
            await on_complete({"session_id": req.session_id, "page_url": req.page_url, "lang": req.lang,
                               "question": question, "answer": text, "status": "limited", "model": f"limit:{scope}"})
        except Exception:
            log.exception("conversation log failed")


async def run_chat(req: ChatRequest, store: VectorStore, llm: OllamaClient, settings: Settings,
                   profile: PromptProfile | None = None,
                   on_complete: Callable[[dict], Awaitable[None]] | None = None,
                   chat_model: ChatModel | None = None) -> AsyncIterator[str]:
    """Yield SSE events. `on_complete` receives a summary of the exchange (for the conversation log).
    `llm` embeds the question; `chat_model` writes the answer (default: `llm`'s local CHAT_MODEL).
    `profile`: this install's organization name and rules (default: none, named after SITE_URL)."""
    started = time.perf_counter()
    question = req.message[: settings.max_message_chars]
    # Keep only the latest turns: bounded prompt size, and old turns rarely matter.
    history = [m.model_dump() for m in req.history[-2 * settings.max_history_turns:]]
    # status: ok | error | aborted (the visitor left before the answer finished)
    record = {"session_id": req.session_id, "page_url": req.page_url, "lang": req.lang, "question": question,
              "answer": "", "sources": [], "cited": [], "grounded": False, "status": "aborted"}
    answer_parts: list[str] = []
    model = chat_model or llm
    # Which model answered, for usage/cost tracking in the admin panel
    record["model"] = chat_model.label if chat_model else f"local:{getattr(llm, 'settings', settings).chat_model}"
    stats = ChatStats()

    try:
        # The question's own language wins over the page's declared language (some French sites
        # declare lang="en").
        lang = detect_lang(question) or (req.lang or "")[:2].lower() or None
        sources = await retrieve(retrieval_query(question, history), store, llm, settings, lang=lang)
        record["sources"] = [s.public() for s in sources]
        yield sse("sources", {"sources": record["sources"]})

        first_token_ms = None
        profile = profile or PromptProfile(preset=settings.site_preset, site_url=settings.site_url)
        messages = build_messages(question, sources, history, req.page_url, profile)
        async for piece in model.chat_stream(messages, stats):
            if first_token_ms is None:
                first_token_ms = round((time.perf_counter() - started) * 1000)
            answer_parts.append(piece)
            yield sse("token", {"text": piece})

        answer = "".join(answer_parts)
        valid_ids = {s.id for s in sources}
        cited = sorted({int(n) for n in _CITATION.findall(answer)} & valid_ids)
        yield sse("links", {"links": cited_links(sources, cited, settings.max_links, lang)})
        latency_ms = round((time.perf_counter() - started) * 1000)
        record.update(answer=answer, cited=cited, grounded=bool(cited), status="ok",
                      latency_ms=latency_ms, first_token_ms=first_token_ms)
        yield sse("done", {
            "grounded": bool(cited),
            "cited": cited,
            "usage": {"prompt_tokens": stats.prompt_tokens, "completion_tokens": stats.completion_tokens},
            "first_token_ms": first_token_ms,
            "latency_ms": latency_ms,
        })
    except Exception:
        log.exception("chat failed")
        record.update(status="error", latency_ms=round((time.perf_counter() - started) * 1000))
        # Never leak internals to visitors; details are in the server log.
        yield sse("error", {"message": "The assistant is temporarily unavailable. Please try again later."})
    finally:
        # Also runs when the visitor disconnects mid-answer (the generator is closed).
        if on_complete is not None:
            if record["status"] != "ok":
                record["answer"] = "".join(answer_parts)
            # 0 = the model reported no usage (failed or aborted before the end)
            record.update(prompt_tokens=stats.prompt_tokens or None, completion_tokens=stats.completion_tokens or None)
            try:
                await on_complete(record)
            except Exception:
                log.exception("conversation log failed")
