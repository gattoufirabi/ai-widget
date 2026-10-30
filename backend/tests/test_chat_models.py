"""Model picker: providers, API keys (write-only), admin endpoints. No network: fake transports and clients."""
import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.chat_models import (AnthropicChat, ChatModelChoice, ChatModels, ModelUnavailable, OpenAICompatibleChat,
                             active_chat_model)
from app.llm import ChatStats
from app.main import get_chat_models
from app.provider_keys import ProviderKeys
from tests.conftest import FakeLLM
from tests.test_admin import admin, login  # noqa: F401  (fixture)


def collect(stream) -> str:
    async def run():
        return "".join([piece async for piece in stream])
    return asyncio.run(run())


def test_openai_compatible_stream_is_parsed_and_usage_kept():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["authorization"]
        seen["url"] = str(request.url)
        seen["body"] = json.loads(request.content)
        lines = [{"choices": [{"delta": {"role": "assistant"}}]},
                 {"choices": [{"delta": {"content": "Bonjour"}}]},
                 {"choices": [{"delta": {"content": " [1]."}}]},
                 {"choices": [], "usage": {"prompt_tokens": 120, "completion_tokens": 4}}]
        body = "".join(f"data: {json.dumps(x)}\n\n" for x in lines) + "data: [DONE]\n\n"
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    chat = OpenAICompatibleChat("https://ai.example/v1", "sk-test", "qwen3-32b", "ai.example:qwen3-32b", 0.2)
    chat._client = httpx.AsyncClient(base_url="https://ai.example/v1/", transport=httpx.MockTransport(handler),
                                     headers={"Authorization": "Bearer sk-test"})
    stats = ChatStats()
    assert collect(chat.chat_stream([{"role": "user", "content": "Salut"}], stats)) == "Bonjour [1]."
    assert seen["url"] == "https://ai.example/v1/chat/completions" and seen["auth"] == "Bearer sk-test"
    assert seen["body"]["model"] == "qwen3-32b" and seen["body"]["temperature"] == 0.2 and seen["body"]["stream"]
    assert (stats.prompt_tokens, stats.completion_tokens) == (120, 4)


def test_openai_compatible_error_is_raised_with_status():
    chat = OpenAICompatibleChat("https://ai.example/v1", "bad", "m", "ai.example:m", None)
    chat._client = httpx.AsyncClient(base_url="https://ai.example/v1/",
                                     transport=httpx.MockTransport(lambda r: httpx.Response(401, text="bad key")))
    with pytest.raises(RuntimeError, match="401"):
        collect(chat.chat_stream([{"role": "user", "content": "x"}]))


class FakeAnthropicStream:
    def __init__(self, texts, stop_reason="end_turn"):
        self.texts, self.stop_reason = texts, stop_reason

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    @property
    async def text_stream(self):  # property returning an async generator, like the SDK
        for t in self.texts:
            yield t

    async def get_final_message(self):
        return SimpleNamespace(stop_reason=self.stop_reason, stop_details=SimpleNamespace(category="cyber"),
                               usage=SimpleNamespace(input_tokens=900, output_tokens=12))


def fake_anthropic(calls, stop_reason="end_turn"):
    def stream(**kwargs):
        calls.append(kwargs)
        return FakeAnthropicStream(["Bonjour ", "[1]"], stop_reason)
    return SimpleNamespace(messages=SimpleNamespace(stream=stream),
                           beta=SimpleNamespace(messages=SimpleNamespace(stream=stream)))


def test_anthropic_gets_system_separately_low_effort_and_fallback_only_where_supported():
    messages = [{"role": "system", "content": "Rules"}, {"role": "user", "content": "Q1"},
                {"role": "assistant", "content": "A1"}, {"role": "user", "content": "Q2"}]
    for model, wants_fallback in [("claude-haiku-5-5", False), ("claude-sonnet-5-5", True)]:
        calls, stats = [], ChatStats()
        chat = AnthropicChat("sk-ant-test", model)
        chat._client = fake_anthropic(calls)
        assert collect(chat.chat_stream(messages, stats)) == "Bonjour [1]"
        call = calls[0]
        assert call["system"] == "Rules" and [m["role"] for m in call["messages"]] == ["user", "assistant", "user"]
        assert call["output_config"] == {"effort": "low"} and "temperature" not in call
        assert ("fallbacks" in call) is wants_fallback
        assert (stats.prompt_tokens, stats.completion_tokens) == (900, 12)


def test_anthropic_refusal_becomes_an_error():
    chat = AnthropicChat("k", "claude-haiku-5-5")
    chat._client = fake_anthropic([], stop_reason="refusal")
    with pytest.raises(RuntimeError, match="declined"):
        collect(chat.chat_stream([{"role": "user", "content": "x"}]))


def test_choice_validation_and_local_fallback(settings, tmp_path):
    models, keys = ChatModels(settings, FakeLLM()), ProviderKeys(tmp_path / "k.json", settings)
    with pytest.raises(ModelUnavailable, match="No API key"):
        models.get(ChatModelChoice(provider="anthropic", model="claude-haiku-5-5"), None)
    with pytest.raises(ModelUnavailable, match="base URL"):
        models.get(ChatModelChoice(provider="openai_compatible", model="m"), "key")
    # A saved choice whose key disappeared keeps the assistant online on the local model
    chosen = active_chat_model(ChatModelChoice(provider="openai", model="gpt-6-luna"), keys, models)
    assert chosen.label == f"local:{settings.chat_model}"


def test_keys_come_from_admin_then_env_and_are_never_returned(settings, tmp_path):
    keys = ProviderKeys(tmp_path / "k.json", settings.model_copy(update={"openai_api_key": SecretStr("sk-env")}))
    assert keys.get("openai") == "sk-env" and keys.source("openai") == "env"
    keys.set("openai", "sk-admin")
    assert keys.get("openai") == "sk-admin" and keys.source("openai") == "admin"
    keys.set("openai", "")
    assert keys.source("openai") == "env" and keys.source("anthropic") is None


def test_admin_model_picker_flow(admin, monkeypatch):  # noqa: F811
    http, _, _ = admin
    login(http)
    options = http.get("/admin/models").json()
    assert options["current"]["provider"] == "local" and options["keys"]["anthropic"] is None
    assert options["local_models"] == ["qwen3:8b", "qwen3:14b"]  # the embedding model is not a chat model

    settings_body = http.get("/admin/settings").json()
    choice = {"provider": "anthropic", "model": "claude-haiku-5-5", "base_url": None}
    resp = http.put("/admin/settings", json={**settings_body, "chat_model": choice})
    assert resp.status_code == 400 and "No API key" in resp.json()["detail"]

    assert http.put("/admin/models/keys/anthropic", json={"api_key": "sk-ant-secret"}).json()["source"] == "admin"
    assert "sk-ant-secret" not in http.get("/admin/models").text  # write-only

    # The chosen model answers visitors (a fake stands in for the provider)
    answered = FakeLLM(reply="Réponse de Claude [1].")
    registry = get_chat_models(FakeLLM())
    monkeypatch.setattr(registry, "_build", lambda c, k: SimpleNamespace(label=f"{c.provider}:{c.model}",
                                                                          chat_stream=answered.chat_stream))
    from app.main import app
    app.dependency_overrides[get_chat_models] = lambda: registry
    assert http.put("/admin/settings", json={**settings_body, "chat_model": choice}).status_code == 200
    assert http.get("/admin/stats").json()["models"]["chat"] == "anthropic:claude-haiku-5-5"
    test = http.post("/admin/models/test", json=choice).json()
    assert test["ok"] and "Claude" in test["reply"]
    events = http.post("/chat", json={"message": "opening hours"}).text
    assert "Claude" in events and answered.last_messages
    logged = http.get("/admin/conversations").json()["items"][0]
    assert (logged["model"], logged["prompt_tokens"], logged["completion_tokens"]) == ("anthropic:claude-haiku-5-5", 100, 10)
    assert http.get("/admin/stats").json()["per_model"][0]["model"] == "anthropic:claude-haiku-5-5"


def test_model_routes_require_login(admin):  # noqa: F811
    http, _, _ = admin
    assert http.get("/admin/models").status_code == 401
    assert http.put("/admin/models/keys/openai", json={"api_key": "x"}).status_code == 401
    assert http.post("/admin/models/test", json={"provider": "local"}).status_code == 401


def test_compatible_api_works_without_key_and_explains_auth_errors(settings):
    """OVHcloud AI Endpoints accepts anonymous calls (rate-limited): no key, no Authorization header."""
    models = ChatModels(settings, FakeLLM())
    choice = ChatModelChoice(provider="openai_compatible", model="gpt-oss-120b",
                             base_url="https://oai.endpoints.kepler.ai.cloud.ovh.net/v1")
    chat = models.get(choice, None)
    assert "authorization" not in chat._client.headers
    with pytest.raises(ModelUnavailable, match="No API key"):  # Anthropic and OpenAI still need one
        models.get(ChatModelChoice(provider="openai", model="gpt-6-luna"), None)

    chat._client = httpx.AsyncClient(base_url="https://x.test/v1/", transport=httpx.MockTransport(
        lambda r: httpx.Response(401, text='{"message":"Your token is not allowed"}')))
    with pytest.raises(RuntimeError, match="rejected the API key"):
        collect(chat.chat_stream([{"role": "user", "content": "x"}]))


def test_compatible_api_keys_are_kept_per_address(settings, tmp_path):
    from app.provider_keys import key_slot
    keys = ProviderKeys(tmp_path / "k.json", settings.model_copy(update={"openai_compatible_api_key": SecretStr("env-key")}))
    mistral = ChatModelChoice(provider="openai_compatible", model="m", base_url="https://api.mistral.ai/v1")
    groq = ChatModelChoice(provider="openai_compatible", model="g", base_url="https://api.groq.com/openai/v1")
    assert key_slot("openai_compatible", mistral.base_url) == "openai_compatible:api.mistral.ai"
    assert keys.for_choice(mistral) == "env-key"  # nothing saved for the address: the shared .env key
    keys.set("openai_compatible:api.mistral.ai", "mistral-key")
    assert keys.for_choice(mistral) == "mistral-key" and keys.for_choice(groq) == "env-key"  # never Mistral's key
    keys.set("openai_compatible", "old-shared-key")  # saved by an older version, without an address
    assert keys.for_choice(groq) == "old-shared-key" and keys.source("openai_compatible:api.groq.com") == "admin"


def test_model_list_comes_from_the_provider(admin):  # noqa: F811
    from app import admin as admin_routes
    from app.providers_catalog import chat_model_ids, list_models
    http, _, _ = admin
    login(http)
    catalog = http.get("/admin/models").json()["catalog"]
    assert {"anthropic", "openai", "mistral", "ovh"} <= {p["id"] for p in catalog}
    assert all(p["provider"] != "openai_compatible" or p["base_url"].startswith("https://") for p in catalog)
    # Keys saved per address; the picker sees where each key comes from, never the key
    assert http.put("/admin/models/keys/openai_compatible",
                    json={"api_key": "mistral-secret", "base_url": "https://api.mistral.ai/v1"}).json()["source"] == "admin"
    sources = {p["id"]: p["key"] for p in http.get("/admin/models").json()["catalog"]}
    assert sources["mistral"] == "admin" and sources["groq"] is None
    assert "mistral-secret" not in http.get("/admin/models").text

    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("authorization")))
        return httpx.Response(200, json={"data": [{"id": "mistral-small-latest"}, {"id": "mistral-embed"},
                                                  {"id": "codestral-latest"}]})
    found = asyncio.run(list_models("openai_compatible", "https://api.mistral.ai/v1", "k",
                                    transport=httpx.MockTransport(handler)))
    assert found == ["codestral-latest", "mistral-small-latest"]  # embedding models are left out
    assert seen == [("https://api.mistral.ai/v1/models", "Bearer k")]
    assert chat_model_ids(["gpt-6-luna", "text-embedding-3-small", "whisper-1", "tts-1"]) == ["gpt-6-luna"]
    assert chat_model_ids(["bge-m3", "bge-multilingual-gemma2", "gpt-oss-120b", "Qwen3.6-27B",
                           "stable-diffusion-xl-base-v10", "Qwen2.5-VL-72B-Instruct"]) == [
        "gpt-oss-120b", "Qwen2.5-VL-72B-Instruct", "Qwen3.6-27B"]  # OVHcloud's list, October 2026

    async def fake_list(provider, base_url, api_key, transport=None):
        assert api_key == "mistral-secret"  # the address's own key
        return ["mistral-small-latest"]
    admin_routes.list_models, original = fake_list, admin_routes.list_models
    try:
        resp = http.post("/admin/models/available", json={"provider": "openai_compatible", "base_url": "https://api.mistral.ai/v1"})
        assert resp.json() == {"models": ["mistral-small-latest"], "error": None}
    finally:
        admin_routes.list_models = original
    assert http.post("/admin/models/available", json={"provider": "openai_compatible"}).status_code == 400
