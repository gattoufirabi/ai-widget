"""Admin API used by admin-ui (via its /api proxy). Everything except /admin/login requires a session."""
import logging
import re
import time
from collections import defaultdict
from pathlib import Path
from typing import Literal

import httpx

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field, HttpUrl
from starlette.concurrency import run_in_threadpool

from app.assistant_settings import AssistantSettings, SettingsStore
from app.auth import COOKIE_NAME, admin_configured, create_token, require_admin, verify_password
from app.chat_models import NEEDS_KEY, ChatModelChoice, ChatModels, ModelUnavailable, active_chat_model
from app.config import Settings, get_settings
from app.conversation_log import ConversationLog
from app.deps import (get_chat_models, get_conversation_log, get_llm, get_provider_keys, get_settings_store,
                      get_store)
from app.llm import ChatStats, OllamaClient
from app.provider_keys import ProviderKeys, key_slot
from app.providers_catalog import CATALOG, list_models
from app.rag.crawl_site import CRAWL_LOCK, index_site
from app.rag.ingest_pdf import INGEST_LOCK, ingest_file, remove_document, sync_folder
from app.rag.prompts import PromptProfile
from app.rag.store import DOCUMENTS, SITE_PAGES, VectorStore
from app.rule_drafts import clean_rules, collect_material, draft_messages
from app.usage_limits import platform_usage

router = APIRouter(prefix="/admin", tags=["admin"])
log = logging.getLogger(__name__)

# --- session ------------------------------------------------------------------

class Login(BaseModel):
    username: str
    password: str


@router.post("/login")
async def login(body: Login, response: Response, settings: Settings = Depends(get_settings)):
    if not admin_configured(settings):
        raise HTTPException(503, "Admin access is not configured (set ADMIN_PASSWORD_HASH and SECRET_KEY).")
    # PBKDF2 is deliberately slow (~0.3 s): run it off the event loop.
    ok = body.username == settings.admin_username and await run_in_threadpool(
        verify_password, body.password, settings.admin_password_hash
    )
    if not ok:
        raise HTTPException(401, "Invalid username or password")
    response.set_cookie(
        COOKIE_NAME,
        create_token(body.username, settings.secret_key, settings.session_hours * 3600),
        max_age=settings.session_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return {"username": body.username}


@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me")
async def me(username: str = Depends(require_admin)):
    return {"username": username}


# --- documents ----------------------------------------------------------------

SAFE_NAME = re.compile(r"[^\w.\- ]+", re.UNICODE)


def _safe_pdf_name(name: str) -> str:
    base = Path(name).name  # drop any directory part
    stem = SAFE_NAME.sub("_", Path(base).stem).strip(" ._") or "document"
    return f"{stem[:120]}.pdf"


def _resolve_inside(root: Path, filename: str) -> Path:
    path = (root / filename).resolve()
    if not path.is_relative_to(root.resolve()):
        raise HTTPException(400, "Invalid file name")
    return path


@router.get("/documents", dependencies=[Depends(require_admin)])
async def list_documents(settings: Settings = Depends(get_settings), store: VectorStore = Depends(get_store)):
    """Indexed documents plus PDFs on disk that are not indexed (e.g. scans without text)."""
    metas = store.collection(DOCUMENTS).get(include=["metadatas"])["metadatas"] or []
    docs: dict[str, dict] = {}
    pages: dict[str, set[int]] = defaultdict(set)
    for m in metas:
        d = docs.setdefault(m["filename"], {"filename": m["filename"], "title": m.get("title", ""), "chunks": 0,
                                            "ingested_at": m.get("ingested_at"), "size_bytes": None})
        d["chunks"] += 1
        pages[m["filename"]].add(int(m["page"]))

    root = settings.pdf_path
    root.mkdir(parents=True, exist_ok=True)
    for path in root.rglob("*.pdf"):
        name = path.relative_to(root).as_posix()
        docs.setdefault(name, {"filename": name, "title": "", "chunks": 0, "ingested_at": None})
        docs[name]["size_bytes"] = path.stat().st_size

    return sorted(
        ({**d, "pages_with_text": len(pages[d["filename"]]), "indexed": d["chunks"] > 0} for d in docs.values()),
        key=lambda d: d["filename"].lower(),
    )


@router.post("/documents", dependencies=[Depends(require_admin)])
async def upload_document(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    store: VectorStore = Depends(get_store),
    llm: OllamaClient = Depends(get_llm),
):
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are accepted")
    data = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File larger than {settings.max_upload_mb} MB")
    if not data.startswith(b"%PDF"):
        raise HTTPException(400, "This file is not a valid PDF")

    root = settings.pdf_path
    root.mkdir(parents=True, exist_ok=True)
    target = _resolve_inside(root, _safe_pdf_name(file.filename or "document.pdf"))
    tmp = target.with_suffix(".uploading")
    tmp.write_bytes(data)
    tmp.replace(target)  # replacing an existing PDF re-indexes it (content hash changes)

    def ingest():
        with INGEST_LOCK:
            return ingest_file(target, root, store, llm, settings)

    try:
        result = await run_in_threadpool(ingest)
    except Exception as exc:
        raise HTTPException(500, f"The file was saved but could not be indexed: {exc}") from exc
    return result.__dict__


@router.delete("/documents/{filename:path}", dependencies=[Depends(require_admin)])
async def delete_document(filename: str, settings: Settings = Depends(get_settings),
                          store: VectorStore = Depends(get_store)):
    path = _resolve_inside(settings.pdf_path, filename)
    existed = path.exists()
    if existed:
        path.unlink()
    remove_document(filename, store)
    return {"filename": filename, "deleted_file": existed}


@router.get("/documents/{filename:path}/text", dependencies=[Depends(require_admin)])
async def document_text(filename: str, store: VectorStore = Depends(get_store)):
    """The text the assistant actually sees, page by page (to spot bad extraction or scans)."""
    res = store.collection(DOCUMENTS).get(where={"filename": filename}, include=["documents", "metadatas"])
    if not res["ids"]:
        raise HTTPException(404, "Document not indexed")
    pages: dict[int, list[tuple[int, str]]] = defaultdict(list)
    for text, meta in zip(res["documents"], res["metadatas"]):
        pages[int(meta["page"])].append((int(meta.get("chunk", 0)), text))
    return {
        "filename": filename,
        "title": res["metadatas"][0].get("title", ""),
        "pages": [{"page": p, "chunks": [t for _, t in sorted(chunks)]} for p, chunks in sorted(pages.items())],
    }


@router.post("/documents/reindex", dependencies=[Depends(require_admin)])
async def reindex_documents(settings: Settings = Depends(get_settings), store: VectorStore = Depends(get_store),
                            llm: OllamaClient = Depends(get_llm)):
    def run():
        with INGEST_LOCK:
            return sync_folder(settings.pdf_path, store, llm, settings)

    # sync_folder reports a failing PDF in its result; what is left is the embeddings provider failing
    return [r.__dict__ for r in await _indexing_errors_as_502("Re-indexing", run_in_threadpool(run))]


# --- website ------------------------------------------------------------------

@router.get("/site", dependencies=[Depends(require_admin)])
async def site_index(settings: Settings = Depends(get_settings), store: VectorStore = Depends(get_store)):
    metas = store.collection(SITE_PAGES).get(include=["metadatas"])["metadatas"] or []
    entries: dict[str, dict] = {}
    for m in metas:
        entries.setdefault(m["url"], {"url": m["url"], "kind": m["kind"], "title": m["title"],
                                      "section": m.get("section", ""), "crawled_at": m.get("crawled_at")})
    last = max((e["crawled_at"] for e in entries.values() if e["crawled_at"]), default=None)
    return {"site_url": settings.site_url, "last_crawl": last, "crawling": CRAWL_LOCK.locked(),
            "entries": sorted(entries.values(), key=lambda e: e["url"])}


@router.post("/site/crawl", dependencies=[Depends(require_admin)])
async def crawl_site(settings: Settings = Depends(get_settings), store: VectorStore = Depends(get_store),
                     llm: OllamaClient = Depends(get_llm)):
    if not CRAWL_LOCK.acquire(blocking=False):
        raise HTTPException(409, "A crawl is already running")
    try:
        result = await _indexing_errors_as_502(
            "The crawl", run_in_threadpool(index_site, settings.site_url, store, llm, settings))
    finally:
        CRAWL_LOCK.release()
    return result.__dict__


async def _indexing_errors_as_502(what: str, job):
    """Embedding failures (provider down, wrong key or model, limits) as a message the admin panel can show,
    instead of a 500 with a traceback. The site's and PDFs' current entries stay: they are only replaced once
    the new vectors exist."""
    try:
        return await job
    except (RuntimeError, httpx.HTTPError) as exc:
        log.warning("%s failed: %s", what, exc)
        raise HTTPException(502, f"{what} failed: {str(exc)[:400]}") from exc


# --- settings, conversations, stats ---------------------------------------------

@router.get("/settings", dependencies=[Depends(require_admin)])
async def get_assistant_settings(store: SettingsStore = Depends(get_settings_store)):
    return store.load().model_dump(mode="json")


@router.put("/settings", dependencies=[Depends(require_admin)])
async def put_assistant_settings(body: AssistantSettings, store: SettingsStore = Depends(get_settings_store),
                                 keys: ProviderKeys = Depends(get_provider_keys),
                                 models: ChatModels = Depends(get_chat_models)):
    try:  # refuse a model choice that can't work (no key, no model name, no address)
        models.get(body.chat_model, keys.for_choice(body.chat_model))
    except ModelUnavailable as exc:
        raise HTTPException(400, str(exc)) from exc
    return store.save(body).model_dump(mode="json")


class RuleDraftRequest(BaseModel):
    organization_name: str = Field("", max_length=80)  # the form's current value (may be unsaved)


@router.post("/settings/draft-rules", dependencies=[Depends(require_admin)])
async def draft_business_rules(body: RuleDraftRequest, settings: Settings = Depends(get_settings),
                               store: VectorStore = Depends(get_store),
                               assistant: SettingsStore = Depends(get_settings_store),
                               keys: ProviderKeys = Depends(get_provider_keys),
                               models: ChatModels = Depends(get_chat_models)):
    """Draft business rules from the indexed website and PDFs with the saved chat model. Nothing is
    saved: the manager reviews the draft in the form."""
    material = await run_in_threadpool(collect_material, store, settings)
    if not material.text:
        raise HTTPException(400, "Nothing is indexed yet: crawl the website or upload PDFs first.")
    current = assistant.load()
    org = PromptProfile(organization=body.organization_name or current.organization_name,
                        site_url=settings.site_url).org
    model = active_chat_model(current.chat_model, keys, models)
    stats, parts, started = ChatStats(), [], time.perf_counter()
    try:
        async for piece in model.chat_stream(draft_messages(material.text, org, settings.site_preset), stats):
            parts.append(piece)
    except Exception as exc:  # provider down, rate limit...
        log.warning("rule draft failed for %s: %s", model.label, exc)
        raise HTTPException(502, f"{model.label} could not write the draft: {str(exc)[:300]}") from exc
    rules = clean_rules("".join(parts))
    if not rules:
        raise HTTPException(502, f"{model.label} returned no usable rules. Try again.")
    return {"rules": rules, "model": model.label, "pages": material.pages, "documents": material.documents,
            "latency_ms": round((time.perf_counter() - started) * 1000),
            "usage": {"prompt_tokens": stats.prompt_tokens, "completion_tokens": stats.completion_tokens}}


# --- AI model -------------------------------------------------------------------

class ApiKey(BaseModel):
    api_key: str = Field("", max_length=500)  # "" removes the key saved in the admin panel
    base_url: HttpUrl | None = None  # openai_compatible: the key belongs to this address


class ModelListRequest(BaseModel):
    provider: Literal["anthropic", "openai", "openai_compatible"]
    base_url: HttpUrl | None = None


@router.get("/models", dependencies=[Depends(require_admin)])
async def model_options(settings: Settings = Depends(get_settings), llm: OllamaClient = Depends(get_llm),
                        keys: ProviderKeys = Depends(get_provider_keys),
                        store: SettingsStore = Depends(get_settings_store)):
    """What the model picker needs: the current choice, local models, and which API keys are set."""
    try:
        local = [m for m in await llm.list_models() if m.split(":")[0] != settings.embed_model.split(":")[0]]
    except httpx.HTTPError:
        local = []  # Ollama down or not installed (API-only deployment)
    return {
        "current": store.load().chat_model.model_dump(mode="json"),
        "default_local_model": settings.chat_model,
        "local_available": settings.uses_ollama,  # False: no Ollama, answers must come from an API
        "local_models": local,
        "keys": {p: keys.source(p) for p in sorted(NEEDS_KEY)},  # "admin" | "env" | None, never the key
        # Popular APIs for the picker, with where their key comes from (per address for compatible APIs)
        "catalog": [{**p, "key": keys.source(key_slot(p["provider"], p["base_url"]))} for p in CATALOG],
    }


@router.put("/models/keys/{provider}", dependencies=[Depends(require_admin)])
async def set_api_key(provider: Literal["anthropic", "openai", "openai_compatible"], body: ApiKey,
                      keys: ProviderKeys = Depends(get_provider_keys)):
    slot = key_slot(provider, body.base_url)
    await run_in_threadpool(keys.set, slot, body.api_key.strip() or None)
    return {"provider": provider, "source": keys.source(slot)}


@router.get("/models/key-source", dependencies=[Depends(require_admin)])
async def key_source(provider: Literal["anthropic", "openai", "openai_compatible"], base_url: HttpUrl | None = None,
                     keys: ProviderKeys = Depends(get_provider_keys)):
    """Where the key for this provider (and address) comes from: "admin" | "env" | null. Never the key."""
    return {"source": keys.source(key_slot(provider, base_url))}


@router.post("/models/available", dependencies=[Depends(require_admin)])
async def available_models(body: ModelListRequest, keys: ProviderKeys = Depends(get_provider_keys)):
    """The chat models a provider offers to the saved key, for the model picker (no typing)."""
    if body.provider == "openai_compatible" and not body.base_url:
        raise HTTPException(400, "Enter the API address (base URL) of the provider.")
    try:
        found = await list_models(body.provider, str(body.base_url) if body.base_url else None,
                                  keys.get(key_slot(body.provider, body.base_url)))
    except Exception as exc:  # no key, wrong key, provider down: the picker falls back to examples
        return {"models": [], "error": str(exc)[:300]}
    return {"models": found, "error": None}


@router.post("/models/test", dependencies=[Depends(require_admin)])
async def test_model(choice: ChatModelChoice, keys: ProviderKeys = Depends(get_provider_keys),
                     models: ChatModels = Depends(get_chat_models)):
    """Send one short question to a model (before saving it) and report the reply or the error."""
    try:
        model = models.get(choice, keys.for_choice(choice))
    except ModelUnavailable as exc:
        raise HTTPException(400, str(exc)) from exc
    stats, parts, started = ChatStats(), [], time.perf_counter()
    messages = [{"role": "system", "content": "This is a connection test. Reply with one short sentence."},
                {"role": "user", "content": "Bonjour, êtes-vous disponible ?"}]
    try:
        async for piece in model.chat_stream(messages, stats):
            parts.append(piece)
    except Exception as exc:  # wrong key, unknown model, provider down...
        log.warning("model test failed for %s: %s", model.label, exc)
        return {"ok": False, "model": model.label, "error": str(exc)[:500]}
    return {"ok": True, "model": model.label, "reply": "".join(parts)[:500],
            "latency_ms": round((time.perf_counter() - started) * 1000),
            "usage": {"prompt_tokens": stats.prompt_tokens, "completion_tokens": stats.completion_tokens}}


@router.get("/conversations", dependencies=[Depends(require_admin)])
async def conversations(
    q: str = Query("", max_length=200),
    unanswered: bool = False,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    log: ConversationLog = Depends(get_conversation_log),
):
    items, total = await run_in_threadpool(log.search, q, unanswered, limit, offset)
    return {"items": items, "total": total}


@router.get("/stats", dependencies=[Depends(require_admin)])
async def stats(days: int = Query(30, ge=1, le=365),
                conversation_log: ConversationLog = Depends(get_conversation_log),
                store: VectorStore = Depends(get_store), settings: Settings = Depends(get_settings),
                assistant: SettingsStore = Depends(get_settings_store),
                keys: ProviderKeys = Depends(get_provider_keys), models: ChatModels = Depends(get_chat_models)):
    data = await run_in_threadpool(conversation_log.stats, days)
    data["index"] = {
        "document_chunks": store.collection(DOCUMENTS).count(),
        "documents": len(store.distinct(DOCUMENTS, "filename")),
        "site_entries": store.collection(SITE_PAGES).count(),
    }
    current = assistant.load()
    chat = active_chat_model(current.chat_model, keys, models)
    data["models"] = {"chat": chat.label, "embed": settings.embedder_id}
    # Platform token usage for the limits in Settings (UTC day and month), whatever the period above
    used = await run_in_threadpool(platform_usage, conversation_log)
    limits = current.usage_limits
    data["limits"] = {"today": {"used": used["day"], "limit": limits.platform_daily_tokens},
                      "month": {"used": used["month"], "limit": limits.platform_monthly_tokens},
                      "visitor_daily_tokens": limits.visitor_daily_tokens}
    return data
