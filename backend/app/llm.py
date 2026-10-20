"""Thin client for the local Ollama server: embeddings + streaming chat.

Without Ollama (OLLAMA_BASE_URL empty), embeddings are made in Python or by an embeddings API instead
(app/embeddings.py, EMBED_PROVIDER), and there is no local chat model: answers come from the AI API picked
in the admin panel.
"""
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass

import httpx

from app.config import Settings, get_settings
from app.embeddings import ApiEmbeddings, PythonEmbeddings

NO_LOCAL_MODEL = ("There is no self-hosted model on this server (OLLAMA_BASE_URL is empty): choose an AI API "
                  "in the admin panel (Settings > AI model).")

EMBED_BATCH_SIZE = 32


@dataclass
class ChatStats:
    prompt_tokens: int = 0
    completion_tokens: int = 0


class OllamaClient:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()
        self._timeout = httpx.Timeout(300.0, connect=5.0)
        self._aclient: httpx.AsyncClient | None = None
        self._api: ApiEmbeddings | PythonEmbeddings | None = None

    @property
    def api(self) -> ApiEmbeddings | PythonEmbeddings:
        """The embedder when it isn't Ollama: Python or an API (created on first use: a missing setting fails there)."""
        if self._api is None:
            self._api = PythonEmbeddings(self.settings) if self.settings.embedder == "python" else ApiEmbeddings(self.settings)
        return self._api

    @property
    def aclient(self) -> httpx.AsyncClient:
        """One pooled connection for all requests (created lazily inside the running event loop)."""
        if self._aclient is None:
            self._aclient = httpx.AsyncClient(base_url=self.settings.ollama_base_url, timeout=self._timeout)
        return self._aclient

    # --- embeddings -------------------------------------------------------
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Synchronous batch embedding (used by ingestion)."""
        if self.settings.embedder != "ollama":
            return self.api.embed(texts)
        vectors: list[list[float]] = []
        with httpx.Client(base_url=self.settings.ollama_base_url, timeout=self._timeout) as client:
            for i in range(0, len(texts), EMBED_BATCH_SIZE):
                resp = client.post("/api/embed", json=self._embed_payload(texts[i:i + EMBED_BATCH_SIZE]))
                resp.raise_for_status()
                vectors.extend(resp.json()["embeddings"])
        return vectors

    async def aembed(self, texts: list[str]) -> list[list[float]]:
        """Async embedding (used per chat request)."""
        if self.settings.embedder != "ollama":
            return await self.api.aembed(texts)
        resp = await self.aclient.post("/api/embed", json=self._embed_payload(texts))
        resp.raise_for_status()
        return resp.json()["embeddings"]

    def _embed_payload(self, texts: list[str]) -> dict:
        return {"model": self.settings.embed_model, "input": texts, "keep_alive": self.settings.keep_alive}

    async def list_models(self) -> list[str]:
        """Locally installed Ollama models (chat candidates for the admin panel)."""
        if not self.settings.uses_ollama:
            return []
        resp = await self.aclient.get("/api/tags", timeout=5)
        resp.raise_for_status()
        return sorted(m["name"] for m in resp.json().get("models", []))

    # --- chat -------------------------------------------------------------
    async def chat_stream(self, messages: list[dict], stats: ChatStats | None = None,
                          model: str | None = None) -> AsyncIterator[str]:
        """Yield answer text pieces as Ollama generates them. Fills `stats` when done.
        `model` overrides CHAT_MODEL (a local model picked in the admin panel)."""
        if not self.settings.uses_ollama:
            raise RuntimeError(NO_LOCAL_MODEL)
        payload = {
            "model": model or self.settings.chat_model,
            "messages": messages,
            "stream": True,
            "think": False,  # qwen3: skip the reasoning trace; we want fast, direct answers
            "keep_alive": self.settings.keep_alive,
            "options": {"num_ctx": self.settings.num_ctx, "temperature": self.settings.temperature},
        }
        async with self.aclient.stream("POST", "/api/chat", json=payload) as resp:
            if resp.status_code != 200:
                body = (await resp.aread()).decode(errors="replace")
                raise RuntimeError(f"Ollama chat failed ({resp.status_code}): {body[:300]}")
            async for line in resp.aiter_lines():
                if not line:
                    continue
                chunk = json.loads(line)
                if "error" in chunk:
                    raise RuntimeError(f"Ollama error: {chunk['error']}")
                piece = chunk.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if chunk.get("done") and stats is not None:
                    stats.prompt_tokens = chunk.get("prompt_eval_count", 0)
                    stats.completion_tokens = chunk.get("eval_count", 0)
