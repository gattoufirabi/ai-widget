"""FastAPI entry point.

Dev server (from the project root):
    .venv\\Scripts\\uvicorn app.main:app --app-dir backend --reload --port 8000
"""
import asyncio
import logging
import os
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.admin import router as admin_router
from app.assistant_settings import SettingsStore
from app.chat import ChatRequest, limited_reply, run_chat
from app.config import Settings, get_settings
from app.conversation_log import ConversationLog
from app.chat_models import ChatModels, active_chat_model
from app.deps import (get_chat_models, get_conversation_log, get_llm, get_provider_keys, get_settings_store,
                      get_store, get_visitor_usage)
from app.llm import OllamaClient
from app.provider_keys import ProviderKeys
from app.maintenance import maintenance_loop
from app.rag.store import DOCUMENTS, VectorStore
from app.ratelimit import RateLimitMiddleware, client_ip
from app.usage_limits import VisitorUsage, check_limits

__all__ = ["app", "get_store", "get_llm", "get_settings_store", "get_conversation_log", "get_provider_keys",
           "get_chat_models", "get_visitor_usage"]

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = None
    if os.environ.get("ASSISTANT_DISABLE_MAINTENANCE") != "1":  # tests set this
        task = asyncio.create_task(
            maintenance_loop(get_settings(), get_store(), get_llm(), get_conversation_log())
        )
    yield
    if task:
        task.cancel()


app = FastAPI(title="Website Assistant API", version="0.3.0", lifespan=lifespan)

# In production the Next.js apps proxy /api/* to this server, so CORS only matters for local tools.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().allowed_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.add_middleware(RateLimitMiddleware, settings=get_settings())
app.include_router(admin_router)


@app.get("/health")
async def health(settings: Settings = Depends(get_settings), store: VectorStore = Depends(get_store)):
    ollama = None  # no Ollama configured (embeddings and answers from APIs): nothing to check here
    if settings.uses_ollama:
        try:
            async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=3) as client:
                ollama = (await client.get("/api/version")).json().get("version", "unknown")
        except httpx.HTTPError:
            pass
    return {
        "status": "ok" if ollama or not settings.uses_ollama else "degraded",
        "ollama": ollama if settings.uses_ollama else "not used",
        "chat_model": settings.chat_model if settings.uses_ollama else None,
        "embed_model": settings.embed_model,
        "embeddings": settings.embedder_id,
        "document_chunks": store.collection(DOCUMENTS).count(),
    }


@app.get("/config")
async def public_config(store: SettingsStore = Depends(get_settings_store)):
    """Branding and greeting for the chat widget. Public: contains nothing secret."""
    return store.load().public()


@app.post("/chat")
async def chat(
    req: ChatRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    store: VectorStore = Depends(get_store),
    llm: OllamaClient = Depends(get_llm),
    assistant: SettingsStore = Depends(get_settings_store),
    conversation_log: ConversationLog = Depends(get_conversation_log),
    keys: ProviderKeys = Depends(get_provider_keys),
    models: ChatModels = Depends(get_chat_models),
    visitors: VisitorUsage = Depends(get_visitor_usage),
):
    ip = client_ip(request)

    async def log_exchange(record: dict) -> None:
        visitors.add(ip, (record.get("prompt_tokens") or 0) + (record.get("completion_tokens") or 0))
        await run_in_threadpool(conversation_log.add, record)

    current = assistant.load()
    hit = await run_in_threadpool(check_limits, current.usage_limits, conversation_log, visitors, ip)
    if hit:
        stream = limited_reply(req, current.usage_limits.message.model_dump(), hit.scope, settings, log_exchange)
    else:
        stream = run_chat(req, store, llm, settings, profile=current.prompt_profile(settings),
                          on_complete=log_exchange, chat_model=active_chat_model(current.chat_model, keys, models))
    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        # no-transform + X-Accel-Buffering stop proxies (Nginx, Next.js) from buffering the stream
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
