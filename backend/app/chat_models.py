"""Chat model providers the site manager can pick in the admin panel.

- "local": a model served by our own Ollama (self-hosted, the default; CHAT_MODEL when no model is named)
- "anthropic": Claude through the official Anthropic SDK
- "openai": OpenAI's Chat Completions API
- "openai_compatible": any API with the same shape at another address (OVHcloud AI Endpoints, Mistral...)

Embeddings always stay local (bge-m3): changing them would mean re-indexing every document.
Visitor questions and the retrieved passages are sent to the provider of a non-local model.
"""
import hashlib
import json
import logging
import re
from collections.abc import AsyncIterator
from typing import Literal, Protocol

import anthropic
import httpx
from pydantic import BaseModel, Field, HttpUrl

from app.config import Settings
from app.llm import NO_LOCAL_MODEL, ChatStats, OllamaClient

log = logging.getLogger(__name__)

Provider = Literal["local", "anthropic", "openai", "openai_compatible"]
PROVIDERS: tuple[str, ...] = ("local", "anthropic", "openai", "openai_compatible")
NEEDS_KEY = {"anthropic", "openai", "openai_compatible"}  # providers that take an API key
# A compatible API may work without one: OVHcloud AI Endpoints allows anonymous calls (2 requests/min per IP
# and model), enough to try a model but not for visitors.
REQUIRES_KEY = {"anthropic", "openai"}
PROVIDER_NAMES = {"local": "the self-hosted model", "anthropic": "Anthropic", "openai": "OpenAI",
                  "openai_compatible": "the compatible API"}

OPENAI_BASE_URL = "https://api.openai.com/v1"
AUTH_HINT = (" (the provider rejected the API key: check that it is valid and meant for this API, e.g. an"
             " OVHcloud AI Endpoints access key from a Public Cloud project with a payment method)")
MAX_ANSWER_TOKENS = 1024  # answers are short (~50-300 tokens); this only bounds a runaway reply

# Claude models with server-side refusal fallback (fallbacks: "default"); Claude Haiku has none.
_CLAUDE_FALLBACK = re.compile(r"^claude-(opus-5|sonnet-5-5|fable-5)")
# Claude models that take output_config.effort (older ones reject it)
_CLAUDE_EFFORT = re.compile(r"^claude-(opus|sonnet|haiku|fable|mythos)-5|^claude-opus-4-[678]")


class ChatModelChoice(BaseModel):
    """Which model writes the answers. Saved with the assistant settings."""
    provider: Provider = "local"
    model: str = Field("", max_length=200)  # "" = CHAT_MODEL from .env (local provider only)
    base_url: HttpUrl | None = None  # openai_compatible only, e.g. https://oai.endpoints.kepler.ai.cloud.ovh.net/v1


class ChatModel(Protocol):
    label: str

    def chat_stream(self, messages: list[dict], stats: ChatStats | None = None) -> AsyncIterator[str]: ...


class LocalChat:
    def __init__(self, ollama: OllamaClient, model: str, default_model: str):
        self.ollama, self.model = ollama, model  # "" = the client's CHAT_MODEL
        self.label = f"local:{model or default_model}"

    def chat_stream(self, messages: list[dict], stats: ChatStats | None = None) -> AsyncIterator[str]:
        if self.model:
            return self.ollama.chat_stream(messages, stats, model=self.model)
        return self.ollama.chat_stream(messages, stats)


class OpenAICompatibleChat:
    """OpenAI Chat Completions, streamed (also OVHcloud AI Endpoints and other compatible APIs)."""

    def __init__(self, base_url: str, api_key: str, model: str, label: str, temperature: float | None):
        self.model, self.label, self.temperature = model, label, temperature
        self._client = httpx.AsyncClient(base_url=base_url.rstrip("/") + "/",
                                         headers={"Authorization": f"Bearer {api_key}"} if api_key else {},
                                         timeout=httpx.Timeout(120.0, connect=10.0))

    async def chat_stream(self, messages: list[dict], stats: ChatStats | None = None) -> AsyncIterator[str]:
        payload: dict = {"model": self.model, "messages": messages, "stream": True,
                         "stream_options": {"include_usage": True}}
        if self.temperature is not None:
            payload["temperature"] = self.temperature
        async with self._client.stream("POST", "chat/completions", json=payload) as resp:
            if resp.status_code != 200:
                body = (await resp.aread()).decode(errors="replace")
                hint = AUTH_HINT if resp.status_code in (401, 403) else ""
                raise RuntimeError(f"{self.label} failed ({resp.status_code}): {body[:300]}{hint}")
            async for line in resp.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                chunk = json.loads(data)
                if chunk.get("error"):
                    raise RuntimeError(f"{self.label} error: {chunk['error']}")
                for choice in chunk.get("choices") or []:
                    piece = (choice.get("delta") or {}).get("content")
                    if piece:
                        yield piece
                usage = chunk.get("usage")
                if usage and stats is not None:
                    stats.prompt_tokens = usage.get("prompt_tokens", 0)
                    stats.completion_tokens = usage.get("completion_tokens", 0)


class AnthropicChat:
    """Claude through the official SDK. Low effort: grounded Q&A from given passages needs little thinking."""

    def __init__(self, api_key: str, model: str):
        self.model, self.label = model, f"anthropic:{model}"
        self._client = anthropic.AsyncAnthropic(api_key=api_key, timeout=120.0, max_retries=2)

    async def chat_stream(self, messages: list[dict], stats: ChatStats | None = None) -> AsyncIterator[str]:
        system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        turns = [{"role": m["role"], "content": m["content"]} for m in messages if m["role"] != "system"]
        kwargs: dict = {"model": self.model, "max_tokens": MAX_ANSWER_TOKENS, "system": system, "messages": turns}
        if _CLAUDE_EFFORT.match(self.model):
            kwargs["output_config"] = {"effort": "low"}
        if _CLAUDE_FALLBACK.match(self.model):
            # A safety classifier may decline; the API then re-runs the request on Anthropic's
            # recommended fallback model instead of returning a refusal.
            stream = self._client.beta.messages.stream(betas=["server-side-fallback-2026-07-01"],
                                                       fallbacks="default", **kwargs)
        else:
            stream = self._client.messages.stream(**kwargs)
        async with stream as s:
            async for text in s.text_stream:
                yield text
            final = await s.get_final_message()
        if final.stop_reason == "refusal":
            raise RuntimeError(f"{self.label} declined the request ({getattr(final.stop_details, 'category', None)})")
        if stats is not None:
            stats.prompt_tokens = final.usage.input_tokens
            stats.completion_tokens = final.usage.output_tokens


class ModelUnavailable(ValueError):
    """The choice can't be used as configured (missing key or address, or no Ollama for a local model)."""


class UnavailableChat:
    """Stands in when no model can answer (no Ollama and no usable API choice): each answer fails with the
    reason, which the server log shows (visitors get the generic "temporarily unavailable" message)."""

    def __init__(self, reason: str):
        self.label, self.reason = "unavailable", reason

    async def chat_stream(self, messages: list[dict], stats: ChatStats | None = None) -> AsyncIterator[str]:
        raise RuntimeError(self.reason)
        yield ""  # pragma: no cover  (makes this an async generator, like the real models)


def active_chat_model(choice: ChatModelChoice, keys, models: "ChatModels") -> ChatModel:
    """The model for visitor chats. A choice that can't be used (its key was removed) falls back to
    the local model rather than taking the assistant offline; without Ollama there is nothing to fall back to."""
    try:
        return models.get(choice, keys.get(choice.provider))
    except ModelUnavailable as exc:
        log.warning("chat model %s/%s unavailable (%s): using the local model", choice.provider, choice.model, exc)
        try:
            return models.get(ChatModelChoice(), None)
        except ModelUnavailable as local_exc:
            return UnavailableChat(f"{exc} {local_exc}" if choice.provider != "local" else str(local_exc))


class ChatModels:
    """Builds the chat model for a choice, reusing clients (and their connections) between requests."""

    def __init__(self, settings: Settings, ollama: OllamaClient):
        self.settings, self.ollama = settings, ollama
        self._cache: dict[str, ChatModel] = {}

    def get(self, choice: ChatModelChoice, api_key: str | None) -> ChatModel:
        if choice.provider == "local" and not self.settings.uses_ollama:
            raise ModelUnavailable(NO_LOCAL_MODEL)
        if choice.provider in REQUIRES_KEY and not api_key:
            raise ModelUnavailable(f"No API key saved for {PROVIDER_NAMES[choice.provider]}: save one first.")
        if choice.provider != "local" and not choice.model:
            raise ModelUnavailable("Choose a model name.")
        if choice.provider == "openai_compatible" and not choice.base_url:
            raise ModelUnavailable("Enter the API address (base URL) of the provider.")
        key_id = hashlib.sha256((api_key or "").encode()).hexdigest()[:16]  # a new key gets a new client
        cache_key = f"{choice.provider}|{choice.model}|{choice.base_url}|{key_id}"
        if cache_key not in self._cache:
            self._cache[cache_key] = self._build(choice, api_key or "")
        return self._cache[cache_key]

    def _build(self, choice: ChatModelChoice, api_key: str) -> ChatModel:
        if choice.provider == "local":
            return LocalChat(self.ollama, choice.model, self.settings.chat_model)
        if choice.provider == "anthropic":
            return AnthropicChat(api_key, choice.model)
        if choice.provider == "openai":
            # OpenAI's reasoning models only accept the default temperature
            return OpenAICompatibleChat(OPENAI_BASE_URL, api_key, choice.model, f"openai:{choice.model}", None)
        host = choice.base_url.host if choice.base_url else "api"
        return OpenAICompatibleChat(str(choice.base_url), api_key, choice.model, f"{host}:{choice.model}",
                                    self.settings.temperature)
